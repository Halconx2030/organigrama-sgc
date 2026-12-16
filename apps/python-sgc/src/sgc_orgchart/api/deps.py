"""Inyección de dependencias para FastAPI."""

from __future__ import annotations

from fastapi import Request

from sgc_orgchart.application.services import OrgChartWorkspaceService, WorkspaceServiceContext
from sgc_orgchart.infrastructure.repository import SqlAlchemyWorkspaceRepository


def get_service(request: Request) -> OrgChartWorkspaceService:
    """Crea un servicio por solicitud para evitar estado mutable compartido."""
    context: WorkspaceServiceContext = request.app.state.service_context
    return context.create_service()


def get_repository(request: Request) -> SqlAlchemyWorkspaceRepository:
    """Obtiene el repositorio SQLAlchemy desde el estado de la aplicación."""
    repo: SqlAlchemyWorkspaceRepository = request.app.state.workspace_repo
    return repo
