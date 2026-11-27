"""Repositorio SQLAlchemy con consultas estrictamente parametrizadas y aislamiento por empresa."""

from __future__ import annotations

import json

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
            companies_rows = session.scalars(select(CompanyRow)).all()
            if not companies_rows:
                default_ws = create_default_workspace()
                self._persist_workspace(session, default_ws)
                session.commit()
                return default_ws

            profiles: list[CompanyProfile] = []
            for comp_row in companies_rows:
                chart_rows = session.scalars(
                    select(OrgChartRow).where(OrgChartRow.company_id == comp_row.id)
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

    def _persist_workspace(self, session: Session, workspace: MultiCompanyWorkspace) -> None:
        session.execute(delete(ChartRevisionRow))
        session.execute(delete(OrgChartRow))
        session.execute(delete(CompanyRow))
        session.execute(delete(WorkspaceStateRow))

        session.add(
            WorkspaceStateRow(
                id=1,
                active_company_id=workspace.activeCompanyId,
                active_chart_id=workspace.activeChartId,
            )
        )

        for company in workspace.companies:
            session.add(
                CompanyRow(
                    id=company.companyId,
                    name=company.name,
                    tax_id=company.taxId,
                    logo_text=company.defaultLogoText,
                    logo_image=company.defaultLogoImage,
                    theme_primary=company.theme.primaryColor,
                    theme_highlight=company.theme.highlightColor,
                    theme_soft=company.theme.softColor,
                    is_active=(company.companyId == workspace.activeCompanyId),
                )
            )
            for chart in company.charts:
                session.add(
                    OrgChartRow(
                        id=chart.chartId,
                        company_id=company.companyId,
                        name=chart.name,
                        updated_at=chart.updatedAt,
                        org_tree_json=chart.orgTree.model_dump_json(),
                        doc_meta_json=chart.docMeta.model_dump_json(),
                    )
                )
                for rev in chart.docMeta.versions:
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
