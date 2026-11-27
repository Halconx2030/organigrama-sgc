"""Inyección de dependencias para FastAPI."""

from __future__ import annotations

from fastapi import Request

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.infrastructure.repository import SqlAlchemyWorkspaceRepository


def get_service(request: Request) -> OrgChartWorkspaceService:
    """Obtiene el servicio de dominio desde el estado de la aplicación."""
    service: OrgChartWorkspaceService = request.app.state.workspace_service
    return service


def get_repository(request: Request) -> SqlAlchemyWorkspaceRepository:
    """Obtiene el repositorio SQLAlchemy desde el estado de la aplicación."""
    repo: SqlAlchemyWorkspaceRepository = request.app.state.workspace_repo
    return repo
