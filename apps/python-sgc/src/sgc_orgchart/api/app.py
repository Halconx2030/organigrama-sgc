"""Fábrica de aplicación FastAPI con OpenAPI 3.1 y persistencia SQLAlchemy."""

from __future__ import annotations

from fastapi import FastAPI

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.config import Settings, get_settings
from sgc_orgchart.infrastructure import (
    SqlAlchemyWorkspaceRepository,
    create_db_engine,
    create_session_factory,
)

from .routes_charts import router as charts_router
from .routes_companies import router as companies_router
from .routes_exports import router as exports_router
from .routes_health import router as health_router


def create_api_app(settings: Settings | None = None) -> FastAPI:
    """Construye la instancia FastAPI configurada y con el esquema inicializado."""
    cfg = settings or get_settings()
    engine = create_db_engine(cfg.database_url)
    session_factory = create_session_factory(engine)
    repo = SqlAlchemyWorkspaceRepository(session_factory)
    repo.ensure_schema()
    service = OrgChartWorkspaceService(repo)

    app = FastAPI(
        title="SGC Org Chart Editor API",
        version="2.0.0",
        description="API REST Multi-Empresa para el Editor de Organigrama SGC (OpenAPI 3.1).",
    )
    app.state.workspace_repo = repo
    app.state.workspace_service = service

    app.include_router(health_router)
    app.include_router(companies_router)
    app.include_router(charts_router)
    app.include_router(exports_router)
    return app
