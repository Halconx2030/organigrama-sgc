"""Rutas REST de organigramas por empresa (/api/v1/companies/{company_id}/charts)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import DomainError, EntityNotFoundError, LastEntityError, OrgChartEntry

from .deps import get_service
from .schemas import CreateChartRequest, RenameChartRequest, UpdateChartContentRequest

router = APIRouter(prefix="/api/v1/companies/{company_id}/charts", tags=["charts"])


def _activate_company_and_chart(
    service: OrgChartWorkspaceService,
    company_id: str,
    chart_id: str | None = None,
) -> None:
    service.select_company(company_id)
    if chart_id is not None:
        service.select_chart(chart_id)


@router.get("", response_model=list[OrgChartEntry])
def list_charts(
    company_id: str,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> list[OrgChartEntry]:
    """Lista los organigramas pertenecientes únicamente a company_id."""
    try:
        company = service.select_company(company_id)
        return list(company.charts)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("", response_model=OrgChartEntry, status_code=201)
def create_chart_endpoint(
    company_id: str,
    body: CreateChartRequest,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> OrgChartEntry:
    """Crea un nuevo organigrama dentro de la empresa indicada."""
    try:
        _activate_company_and_chart(service, company_id)
        return service.create_chart_entry(body.name)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/{chart_id}", response_model=OrgChartEntry)
def get_chart_endpoint(
    company_id: str,
    chart_id: str,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> OrgChartEntry:
    """Obtiene un organigrama específico validando aislamiento por company_id."""
    try:
        _activate_company_and_chart(service, company_id, chart_id)
        return service.active_chart
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.put("/{chart_id}", response_model=OrgChartEntry)
def update_chart_endpoint(
    company_id: str,
    chart_id: str,
    body: UpdateChartContentRequest,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> OrgChartEntry:
    """Reemplaza el árbol y metadatos SGC de un organigrama."""
    try:
        _activate_company_and_chart(service, company_id, chart_id)
        return service.replace_active_chart(body.orgTree, body.docMeta)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except DomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/{chart_id}", response_model=OrgChartEntry)
def rename_chart_endpoint(
    company_id: str,
    chart_id: str,
    body: RenameChartRequest,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> OrgChartEntry:
    """Renombra un organigrama dentro de una empresa."""
    try:
        _activate_company_and_chart(service, company_id, chart_id)
        return service.rename_chart_entry(chart_id, body.name)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except DomainError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{chart_id}", status_code=204)
def delete_chart_endpoint(
    company_id: str,
    chart_id: str,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> None:
    """Elimina un organigrama conservando al menos uno por empresa."""
    try:
        _activate_company_and_chart(service, company_id, chart_id)
        service.delete_chart_entry(chart_id)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except LastEntityError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{chart_id}/undo", response_model=OrgChartEntry)
def undo_chart_endpoint(
    company_id: str,
    chart_id: str,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> OrgChartEntry:
    """Deshace el último cambio registrado en el organigrama."""
    try:
        _activate_company_and_chart(service, company_id, chart_id)
        service.undo()
        return service.active_chart
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/{chart_id}/redo", response_model=OrgChartEntry)
def redo_chart_endpoint(
    company_id: str,
    chart_id: str,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> OrgChartEntry:
    """Rehace el último cambio deshecho en el organigrama."""
    try:
        _activate_company_and_chart(service, company_id, chart_id)
        service.redo()
        return service.active_chart
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
