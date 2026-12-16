"""Rutas REST de solo lectura para revisiones persistidas de organigramas."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import ChartRevisionEntry, EntityNotFoundError
from sgc_orgchart.infrastructure.repository import SqlAlchemyWorkspaceRepository

from .deps import get_repository, get_service

router = APIRouter(
    prefix="/api/v1/companies/{company_id}/charts/{chart_id}/revisions",
    tags=["revisions"],
)


@router.get("", response_model=list[ChartRevisionEntry])
def list_revisions_endpoint(
    company_id: str,
    chart_id: str,
    service: OrgChartWorkspaceService = Depends(get_service),
    repo: SqlAlchemyWorkspaceRepository = Depends(get_repository),
) -> list[ChartRevisionEntry]:
    """Lista las revisiones del organigrama validando su empresa sin mutar estado."""
    try:
        service.get_chart(company_id, chart_id)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return list(repo.list_chart_revisions(company_id, chart_id))


@router.get("/{revision_id}", response_model=ChartRevisionEntry)
def get_revision_endpoint(
    company_id: str,
    chart_id: str,
    revision_id: int,
    service: OrgChartWorkspaceService = Depends(get_service),
    repo: SqlAlchemyWorkspaceRepository = Depends(get_repository),
) -> ChartRevisionEntry:
    """Obtiene una revisión concreta del organigrama aislada por empresa."""
    try:
        service.get_chart(company_id, chart_id)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    revision = repo.get_chart_revision(company_id, chart_id, revision_id)
    if revision is None:
        raise HTTPException(status_code=404, detail="Revisión no encontrada.")
    return revision
