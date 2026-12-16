"""Operaciones puras para gestión Multi-Empresa y migración v1 -> v2."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from datetime import UTC, datetime

from .clone import clone_tree_with_new_ids
from .defaults import (
    DEFAULT_CHART_ID,
    DEFAULT_COMPANY_ID,
    DEFAULT_COMPANY_THEME,
    DEFAULT_META,
    DEFAULT_ORG_DATA,
)
from .exceptions import EntityNotFoundError, LastEntityError, ValidationError
from .models import (
    CompanyProfile,
    CompanyTheme,
    DocumentMeta,
    MultiCompanyWorkspace,
    OrgChartEntry,
    OrgNode,
)
from .templates import get_template
from .validators import normalize_meta, normalize_theme, normalize_tree


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def create_default_workspace() -> MultiCompanyWorkspace:
    """Crea un espacio de trabajo multi-empresa inicial con los datos SGC base."""
    return MultiCompanyWorkspace(
        schemaVersion=2,
        activeCompanyId=DEFAULT_COMPANY_ID,
        activeChartId=DEFAULT_CHART_ID,
        companies=(
            CompanyProfile(
                companyId=DEFAULT_COMPANY_ID,
                name="Mi Empresa",
                taxId="",
                defaultLogoText="Mi Empresa",
                defaultLogoImage="",
                theme=DEFAULT_COMPANY_THEME,
                charts=(
                    OrgChartEntry(
                        chartId=DEFAULT_CHART_ID,
                        name="Organigrama General SGC",
                        updatedAt=_now_iso(),
                        orgTree=DEFAULT_ORG_DATA,
                        docMeta=DEFAULT_META,
                    ),
                ),
            ),
        ),
    )


def get_active_company(workspace: MultiCompanyWorkspace) -> CompanyProfile:
    """Obtiene la empresa activa o la primera disponible."""
    for company in workspace.companies:
        if company.companyId == workspace.activeCompanyId:
            return company
    return workspace.companies[0]


def get_active_chart(workspace: MultiCompanyWorkspace) -> OrgChartEntry:
    """Obtiene el organigrama activo de la empresa seleccionada."""
    company = get_active_company(workspace)
    for chart in company.charts:
        if chart.chartId == workspace.activeChartId:
            return chart
    return company.charts[0]


def create_company(
    workspace: MultiCompanyWorkspace,
    name: str,
    tax_id: str = "",
    default_logo_text: str | None = None,
    default_logo_image: str = "",
    theme: CompanyTheme | None = None,
) -> MultiCompanyWorkspace:
    """Crea una nueva empresa aislada con su propio organigrama inicial y la activa."""
    company_id = _new_id("company")
    chart_id = _new_id("chart")
    safe_name = name.strip() or "Nueva Empresa"
    safe_logo = (default_logo_text or safe_name).strip() or safe_name
    safe_img = default_logo_image if default_logo_image.startswith("data:image/") else ""

    initial_meta = DEFAULT_META.model_copy(update={"logo": safe_logo, "logoImage": safe_img})
    new_company = CompanyProfile(
        companyId=company_id,
        name=safe_name,
        taxId=tax_id.strip(),
        defaultLogoText=safe_logo,
        defaultLogoImage=safe_img,
        theme=theme or DEFAULT_COMPANY_THEME,
        charts=(
            OrgChartEntry(
                chartId=chart_id,
                name="Organigrama General SGC",
                updatedAt=_now_iso(),
                orgTree=DEFAULT_ORG_DATA,
                docMeta=initial_meta,
            ),
        ),
    )
    return workspace.model_copy(
        update={
            "activeCompanyId": company_id,
            "activeChartId": chart_id,
            "companies": (*workspace.companies, new_company),
        }
    )


def update_company(
    workspace: MultiCompanyWorkspace,
    company_id: str,
    name: str | None = None,
    tax_id: str | None = None,
    default_logo_text: str | None = None,
    default_logo_image: str | None = None,
    theme: CompanyTheme | None = None,
) -> MultiCompanyWorkspace:
    """Actualiza datos corporativos y paleta SGC de una empresa existente."""
    updated: list[CompanyProfile] = []
    found = False
    for company in workspace.companies:
        if company.companyId != company_id:
            updated.append(company)
            continue
        found = True
        updated.append(
            company.model_copy(
                update={
                    "name": (name.strip() or company.name) if name is not None else company.name,
                    "taxId": tax_id.strip() if tax_id is not None else company.taxId,
                    "defaultLogoText": (
                        (default_logo_text.strip() or company.defaultLogoText)
                        if default_logo_text is not None
                        else company.defaultLogoText
                    ),
                    "defaultLogoImage": (
                        default_logo_image
                        if default_logo_image is not None
                        else company.defaultLogoImage
                    ),
                    "theme": normalize_theme(theme.model_dump())
                    if theme is not None
                    else company.theme,
                }
            )
        )
    if not found:
        raise EntityNotFoundError("Empresa no encontrada.")
    return workspace.model_copy(update={"companies": tuple(updated)})


def delete_company(workspace: MultiCompanyWorkspace, company_id: str) -> MultiCompanyWorkspace:
    """Elimina una empresa siempre que permanezca al menos una en el workspace."""
    if len(workspace.companies) <= 1:
        raise LastEntityError("Debe existir al menos una empresa en el espacio de trabajo.")

    remaining = tuple(c for c in workspace.companies if c.companyId != company_id)
    if len(remaining) == len(workspace.companies):
        raise EntityNotFoundError("Empresa no encontrada.")

    if workspace.activeCompanyId == company_id:
        next_company = remaining[0]
        next_chart = next_company.charts[0]
        return workspace.model_copy(
            update={
                "activeCompanyId": next_company.companyId,
                "activeChartId": next_chart.chartId,
                "companies": remaining,
            }
        )
    return workspace.model_copy(update={"companies": remaining})


def switch_company(workspace: MultiCompanyWorkspace, company_id: str) -> MultiCompanyWorkspace:
    """Cambia la empresa activa y selecciona su primer organigrama."""
    target = next((c for c in workspace.companies if c.companyId == company_id), None)
    if target is None:
        raise EntityNotFoundError("Empresa no encontrada.")
    return workspace.model_copy(
        update={
            "activeCompanyId": target.companyId,
            "activeChartId": target.charts[0].chartId,
        }
    )


def switch_chart(workspace: MultiCompanyWorkspace, chart_id: str) -> MultiCompanyWorkspace:
    """Cambia el organigrama activo dentro de la empresa actual."""
    company = get_active_company(workspace)
    if not any(ch.chartId == chart_id for ch in company.charts):
        raise EntityNotFoundError("Organigrama no encontrado en la empresa activa.")
    return workspace.model_copy(update={"activeChartId": chart_id})


def create_chart(
    workspace: MultiCompanyWorkspace,
    name: str,
    base_tree: OrgNode | None = None,
    base_meta: DocumentMeta | None = None,
) -> MultiCompanyWorkspace:
    """Crea un nuevo organigrama dentro de la empresa activa."""
    company = get_active_company(workspace)
    chart_id = _new_id("chart")
    safe_name = name.strip() or f"Organigrama {len(company.charts) + 1}"
    new_chart = OrgChartEntry(
        chartId=chart_id,
        name=safe_name,
        updatedAt=_now_iso(),
        orgTree=base_tree or DEFAULT_ORG_DATA,
        docMeta=base_meta
        or DEFAULT_META.model_copy(
            update={"logo": company.defaultLogoText, "logoImage": company.defaultLogoImage}
        ),
    )

    companies = tuple(
        c.model_copy(update={"charts": (*c.charts, new_chart)})
        if c.companyId == company.companyId
        else c
        for c in workspace.companies
    )
    return workspace.model_copy(update={"activeChartId": chart_id, "companies": companies})


def duplicate_chart(workspace: MultiCompanyWorkspace, chart_id: str) -> MultiCompanyWorkspace:
    """Duplica un organigrama con copia profunda de IDs nuevos en la empresa activa."""
    company = get_active_company(workspace)
    source = next((ch for ch in company.charts if ch.chartId == chart_id), None)
    if source is None:
        raise EntityNotFoundError("Organigrama no encontrado.")
    return create_chart(
        workspace,
        f"Copia de {source.name}",
        clone_tree_with_new_ids(source.orgTree),
        source.docMeta.model_copy(deep=True),
    )


def create_chart_from_template(
    workspace: MultiCompanyWorkspace,
    template_id: str,
    name: str | None = None,
) -> MultiCompanyWorkspace:
    """Crea un organigrama en la empresa activa a partir de una plantilla de industria."""
    template = get_template(template_id)
    if template is None:
        raise EntityNotFoundError(f"Plantilla no encontrada: {template_id}")
    safe_name = (name or "").strip() or template.name
    return create_chart(
        workspace,
        safe_name,
        clone_tree_with_new_ids(template.orgTree),
        template.docMeta.model_copy(deep=True),
    )


def duplicate_company(workspace: MultiCompanyWorkspace, company_id: str) -> MultiCompanyWorkspace:
    """Duplica una empresa con sus organigramas y árboles con IDs completamente nuevos."""
    source = next((c for c in workspace.companies if c.companyId == company_id), None)
    if source is None:
        raise EntityNotFoundError("Empresa no encontrada.")
    new_charts = tuple(
        OrgChartEntry(
            chartId=_new_id("chart"),
            name=chart.name,
            updatedAt=_now_iso(),
            orgTree=clone_tree_with_new_ids(chart.orgTree),
            docMeta=chart.docMeta.model_copy(deep=True),
        )
        for chart in source.charts
    )
    new_company = source.model_copy(
        update={
            "companyId": _new_id("company"),
            "name": f"Copia de {source.name}",
            "charts": new_charts,
        }
    )
    return workspace.model_copy(
        update={
            "activeCompanyId": new_company.companyId,
            "activeChartId": new_charts[0].chartId,
            "companies": (*workspace.companies, new_company),
        }
    )


def rename_chart(
    workspace: MultiCompanyWorkspace, chart_id: str, new_name: str
) -> MultiCompanyWorkspace:
    """Renombra un organigrama dentro de la empresa activa."""
    safe_name = new_name.strip()
    if not safe_name:
        raise ValidationError("El nombre del organigrama no puede estar vacío.")
    company = get_active_company(workspace)
    if not any(ch.chartId == chart_id for ch in company.charts):
        raise EntityNotFoundError("Organigrama no encontrado.")

    companies = tuple(
        c.model_copy(
            update={
                "charts": tuple(
                    ch.model_copy(update={"name": safe_name, "updatedAt": _now_iso()})
                    if ch.chartId == chart_id
                    else ch
                    for ch in c.charts
                )
            }
        )
        if c.companyId == company.companyId
        else c
        for c in workspace.companies
    )
    return workspace.model_copy(update={"companies": companies})


def delete_chart(workspace: MultiCompanyWorkspace, chart_id: str) -> MultiCompanyWorkspace:
    """Elimina un organigrama de la empresa activa conservando al menos uno."""
    company = get_active_company(workspace)
    if len(company.charts) <= 1:
        raise LastEntityError("Cada empresa debe mantener al menos un organigrama.")

    remaining = tuple(ch for ch in company.charts if ch.chartId != chart_id)
    if len(remaining) == len(company.charts):
        raise EntityNotFoundError("Organigrama no encontrado.")

    next_chart_id = (
        remaining[0].chartId if workspace.activeChartId == chart_id else workspace.activeChartId
    )
    companies = tuple(
        c.model_copy(update={"charts": remaining}) if c.companyId == company.companyId else c
        for c in workspace.companies
    )
    return workspace.model_copy(update={"activeChartId": next_chart_id, "companies": companies})


def update_active_chart_content(
    workspace: MultiCompanyWorkspace,
    org_tree: OrgNode,
    doc_meta: DocumentMeta,
) -> MultiCompanyWorkspace:
    """Actualiza el árbol y metadatos del organigrama activo."""
    companies = tuple(
        c.model_copy(
            update={
                "charts": tuple(
                    ch.model_copy(
                        update={"updatedAt": _now_iso(), "orgTree": org_tree, "docMeta": doc_meta}
                    )
                    if ch.chartId == workspace.activeChartId
                    else ch
                    for ch in c.charts
                )
            }
        )
        if c.companyId == workspace.activeCompanyId
        else c
        for c in workspace.companies
    )
    return workspace.model_copy(update={"companies": companies})


def migrate_v1_to_workspace(raw_payload: object) -> MultiCompanyWorkspace | None:
    """Migra un respaldo v1 (o árbol suelto) al formato MultiCompanyWorkspace v2."""
    if not isinstance(raw_payload, Mapping):
        return None
    tree_candidate = raw_payload.get("orgTree", raw_payload)
    valid_tree = normalize_tree(tree_candidate)
    if valid_tree is None:
        return None

    valid_meta = normalize_meta(raw_payload.get("docMeta"))
    company_name = valid_meta.logo.strip() or "Mi Empresa"

    return MultiCompanyWorkspace(
        schemaVersion=2,
        activeCompanyId=DEFAULT_COMPANY_ID,
        activeChartId=DEFAULT_CHART_ID,
        companies=(
            CompanyProfile(
                companyId=DEFAULT_COMPANY_ID,
                name=company_name,
                taxId="",
                defaultLogoText=company_name,
                defaultLogoImage=valid_meta.logoImage,
                theme=DEFAULT_COMPANY_THEME,
                charts=(
                    OrgChartEntry(
                        chartId=DEFAULT_CHART_ID,
                        name="Organigrama General SGC",
                        updatedAt=_now_iso(),
                        orgTree=valid_tree,
                        docMeta=valid_meta,
                    ),
                ),
            ),
        ),
    )
