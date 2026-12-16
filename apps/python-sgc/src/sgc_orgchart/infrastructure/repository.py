"""Repositorio SQLAlchemy con consultas estrictamente parametrizadas y aislamiento por empresa."""

from __future__ import annotations

import json
from collections import Counter

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

from sgc_orgchart.domain import (
    CompanyProfile,
    CompanyTheme,
    DocumentMeta,
    MultiCompanyWorkspace,
    OrgChartEntry,
    OrgNode,
    create_default_workspace,
)

from .database import Base
from .orm_models import ChartRevisionRow, CompanyRow, OrgChartRow, WorkspaceStateRow


def _row_to_chart_entry(row: OrgChartRow) -> OrgChartEntry:
    return OrgChartEntry(
        chartId=row.id,
        name=row.name,
        updatedAt=row.updated_at,
        orgTree=OrgNode.model_validate_json(row.org_tree_json),
        docMeta=DocumentMeta.model_validate_json(row.doc_meta_json),
    )


def _row_to_company_profile(row: CompanyRow, charts: tuple[OrgChartEntry, ...]) -> CompanyProfile:
    return CompanyProfile(
        companyId=row.id,
        name=row.name,
        taxId=row.tax_id,
        defaultLogoText=row.logo_text,
        defaultLogoImage=row.logo_image,
        theme=CompanyTheme(
            primaryColor=row.theme_primary,
            highlightColor=row.theme_highlight,
            softColor=row.theme_soft,
        ),
        charts=charts,
    )


class SqlAlchemyWorkspaceRepository:
    """Implementación relacional del puerto WorkspaceRepository."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def ensure_schema(self) -> None:
        """Crea tablas si no existen (usado en tests o bootstrap local sin Alembic)."""
        with self._session_factory() as session:
            bind = session.get_bind()
            Base.metadata.create_all(bind=bind)

    def load_workspace(self) -> MultiCompanyWorkspace:
        """Carga el workspace desde SQLite/PostgreSQL o inicializa el de fábrica."""
        with self._session_factory() as session:
            companies_rows = session.scalars(select(CompanyRow).order_by(CompanyRow.id)).all()
            if not companies_rows:
                default_ws = create_default_workspace()
                self._persist_workspace(session, default_ws)
                session.commit()
                return default_ws

            profiles: list[CompanyProfile] = []
            for comp_row in companies_rows:
                chart_rows = session.scalars(
                    select(OrgChartRow)
                    .where(OrgChartRow.company_id == comp_row.id)
                    .order_by(OrgChartRow.id)
                ).all()
                charts = tuple(_row_to_chart_entry(ch) for ch in chart_rows)
                if charts:
                    profiles.append(_row_to_company_profile(comp_row, charts))

            if not profiles:
                default_ws = create_default_workspace()
                self._persist_workspace(session, default_ws)
                session.commit()
                return default_ws

            state = session.get(WorkspaceStateRow, 1)
            active_company_id = (
                state.active_company_id
                if state and any(c.companyId == state.active_company_id for c in profiles)
                else profiles[0].companyId
            )
            active_company = next(c for c in profiles if c.companyId == active_company_id)
            active_chart_id = (
                state.active_chart_id
                if state
                and any(ch.chartId == state.active_chart_id for ch in active_company.charts)
                else active_company.charts[0].chartId
            )

            return MultiCompanyWorkspace(
                schemaVersion=2,
                activeCompanyId=active_company_id,
                activeChartId=active_chart_id,
                companies=tuple(profiles),
            )

    def save_workspace(self, workspace: MultiCompanyWorkspace) -> None:
        """Guarda transaccionalmente todo el espacio multi-empresa."""
        with self._session_factory() as session:
            self._persist_workspace(session, workspace)
            session.commit()

    def list_companies(self) -> tuple[CompanyProfile, ...]:
        """Lista todas las empresas persistidas."""
        return self.load_workspace().companies

    def list_charts_by_company(self, company_id: str) -> tuple[OrgChartEntry, ...]:
        """Consulta parametrizada estrictamente filtrada por company_id."""
        with self._session_factory() as session:
            rows = session.scalars(
                select(OrgChartRow).where(OrgChartRow.company_id == company_id)
            ).all()
            return tuple(_row_to_chart_entry(row) for row in rows)

    def check_health(self) -> bool:
        """Verifica conectividad real a la base de datos."""
        with self._session_factory() as session:
            session.execute(select(1))
            return True

    def dispose(self) -> None:
        """Libera el engine asociado para evitar conexiones SQLite abiertas."""
        engine = self._session_factory.kw.get("bind")
        if engine is not None:
            engine.dispose()

    def _persist_workspace(self, session: Session, workspace: MultiCompanyWorkspace) -> None:
        """Sincroniza el workspace de forma incremental y conserva revisiones.

        Solo se eliminan empresas/organigramas que ya no existen. Las
        revisiones existentes son append-only: nunca se borran al guardar una
        edición normal, de modo que el control de cambios SGC funciona como
        auditoría.
        """
        desired_company_ids = {company.companyId for company in workspace.companies}
        desired_chart_ids = {
            chart.chartId for company in workspace.companies for chart in company.charts
        }

        existing_companies = {row.id: row for row in session.scalars(select(CompanyRow)).all()}
        existing_charts = {row.id: row for row in session.scalars(select(OrgChartRow)).all()}
        missing_chart_ids = set(existing_charts) - desired_chart_ids
        if missing_chart_ids:
            session.execute(
                delete(ChartRevisionRow).where(ChartRevisionRow.chart_id.in_(missing_chart_ids))
            )
            session.execute(delete(OrgChartRow).where(OrgChartRow.id.in_(missing_chart_ids)))

        missing_company_ids = set(existing_companies) - desired_company_ids
        if missing_company_ids:
            session.execute(delete(CompanyRow).where(CompanyRow.id.in_(missing_company_ids)))

        state = session.get(WorkspaceStateRow, 1)
        if state is None:
            state = WorkspaceStateRow(id=1)
            session.add(state)
        state.active_company_id = workspace.activeCompanyId
        state.active_chart_id = workspace.activeChartId

        for company in workspace.companies:
            company_row = existing_companies.get(company.companyId)
            if company_row is None:
                company_row = CompanyRow(id=company.companyId)
                session.add(company_row)
            company_row.name = company.name
            company_row.tax_id = company.taxId
            company_row.logo_text = company.defaultLogoText
            company_row.logo_image = company.defaultLogoImage
            company_row.theme_primary = company.theme.primaryColor
            company_row.theme_highlight = company.theme.highlightColor
            company_row.theme_soft = company.theme.softColor
            company_row.is_active = company.companyId == workspace.activeCompanyId

            for chart in company.charts:
                chart_row = existing_charts.get(chart.chartId)
                if chart_row is None:
                    chart_row = OrgChartRow(id=chart.chartId)
                    session.add(chart_row)
                chart_row.company_id = company.companyId
                chart_row.name = chart.name
                chart_row.updated_at = chart.updatedAt
                chart_row.org_tree_json = chart.orgTree.model_dump_json()
                chart_row.doc_meta_json = chart.docMeta.model_dump_json()

        # Agrega únicamente revisiones nuevas. El contador conserva duplicados
        # intencionales dentro del mismo organigrama.
        existing_revisions: Counter[tuple[str, str, str, str, str]] = Counter(
            (
                row.chart_id,
                row.version,
                row.description,
                row.responsible,
                row.revision_date,
            )
            for row in session.scalars(select(ChartRevisionRow)).all()
        )
        for company in workspace.companies:
            for chart in company.charts:
                for rev in chart.docMeta.versions:
                    key = (chart.chartId, rev.ver, rev.desc, rev.resp, rev.date)
                    if existing_revisions[key] > 0:
                        existing_revisions[key] -= 1
                        continue
                    session.add(
                        ChartRevisionRow(
                            company_id=company.companyId,
                            chart_id=chart.chartId,
                            version=rev.ver,
                            description=rev.desc,
                            responsible=rev.resp,
                            revision_date=rev.date,
                        )
                    )


def serialize_json_pretty(data: object) -> str:
    """Serializa diccionarios JSON con formato legible."""
    return json.dumps(data, indent=2, ensure_ascii=False)
