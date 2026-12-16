"""Rutas REST de exportación (SVG, PNG, PDF A4, Excel, JSON) e importación."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import EntityNotFoundError, MultiCompanyWorkspace, OrgChartEntry
from sgc_orgchart.exporters import (
    MAX_EXCEL_BYTES,
    export_to_excel,
    export_to_pdf,
    export_to_png,
    export_to_svg,
    import_chart_from_excel,
)
from sgc_orgchart.infrastructure.json_io import (
    export_chart_v1_json,
    export_workspace_json,
    parse_imported_json,
)

from .deps import get_service
from .schemas import ImportJsonRequest

router = APIRouter(tags=["exports"])


@router.get("/api/v1/companies/{company_id}/charts/{chart_id}/export/{fmt}")
def export_chart_endpoint(
    company_id: str,
    chart_id: str,
    fmt: str,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> Response:
    """Exporta el organigrama en formato svg, png, pdf, excel o json."""
    try:
        company, chart = service.export_context(company_id, chart_id)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    fmt_lower = fmt.lower()
    if fmt_lower == "svg":
        return Response(
            content=export_to_svg(chart.orgTree, company.theme), media_type="image/svg+xml"
        )
    if fmt_lower == "png":
        return Response(content=export_to_png(chart.orgTree, company.theme), media_type="image/png")
    if fmt_lower == "pdf":
        return Response(
            content=export_to_pdf(chart.orgTree, chart.docMeta, company.theme),
            media_type="application/pdf",
        )
    if fmt_lower == "excel":
        return Response(
            content=export_to_excel(company, chart),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    if fmt_lower == "json":
        return Response(
            content=export_chart_v1_json(chart.orgTree, chart.docMeta),
            media_type="application/json",
        )
    raise HTTPException(status_code=400, detail=f"Formato de exportación no soportado: {fmt}")


@router.get("/api/v1/workspace/export")
def export_workspace_endpoint(
    service: OrgChartWorkspaceService = Depends(get_service),
) -> Response:
    """Exporta todo el workspace multi-empresa en formato schemaVersion=2."""
    return Response(
        content=export_workspace_json(service.workspace),
        media_type="application/json",
    )


@router.post("/api/v1/workspace/import", response_model=MultiCompanyWorkspace)
def import_workspace_endpoint(
    body: ImportJsonRequest,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> MultiCompanyWorkspace:
    """Importa un respaldo JSON v1 o v2 validando el esquema."""
    parsed = parse_imported_json(body.payload_json)
    if parsed is None:
        raise HTTPException(status_code=400, detail="Payload JSON inválido.")
    kind, data = parsed
    if kind == "workspace-v2" and isinstance(data, MultiCompanyWorkspace):
        return service.replace_workspace(data)
    if isinstance(data, tuple):
        tree, meta = data
        service.replace_active_chart(tree, meta)
        return service.workspace
    raise HTTPException(status_code=400, detail="No se pudo interpretar el respaldo.")


@router.post("/api/v1/companies/{company_id}/charts/import-excel", response_model=OrgChartEntry)
async def import_excel_endpoint(
    company_id: str,
    file: UploadFile,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> OrgChartEntry:
    """Importa un organigrama SGC desde un archivo .xlsx."""
    filename = file.filename or "importado.xlsx"
    if Path(filename).suffix.lower() != ".xlsx":
        raise HTTPException(status_code=400, detail="Solo se permiten archivos .xlsx.")
    try:
        service.select_company(company_id)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    raw = await file.read(MAX_EXCEL_BYTES + 1)
    if len(raw) > MAX_EXCEL_BYTES:
        raise HTTPException(status_code=413, detail="El archivo Excel supera el tamaño máximo.")
    try:
        imported = import_chart_from_excel(raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if imported is None:
        raise HTTPException(
            status_code=400, detail="El archivo Excel no tiene la hoja 'Cargos' válida."
        )
    tree, meta = imported
    return service.create_chart_entry(filename, base_tree=tree, base_meta=meta)
