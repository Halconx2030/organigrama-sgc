"""Fábrica de aplicación FastAPI con OpenAPI 3.1 y persistencia SQLAlchemy."""

from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from sgc_orgchart.application.services import WorkspaceServiceContext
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
from .routes_revisions import router as revisions_router

MAX_HTTP_BODY_BYTES = 16 * 1024 * 1024


def create_api_app(settings: Settings | None = None) -> FastAPI:
    """Construye la instancia FastAPI configurada y con el esquema inicializado."""
    cfg = settings or get_settings()
    engine = create_db_engine(cfg.database_url)
    session_factory = create_session_factory(engine)
    repo = SqlAlchemyWorkspaceRepository(session_factory)
    repo.ensure_schema()
    service_context = WorkspaceServiceContext(repo)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        yield
        repo.dispose()
        engine.dispose()

    app = FastAPI(
        title="SGC Org Chart Editor API",
        version="2.0.0",
        description="API REST Multi-Empresa para el Editor de Organigrama SGC (OpenAPI 3.1).",
        lifespan=lifespan,
    )
    app.state.workspace_repo = repo
    app.state.service_context = service_context
    # Mantiene una instancia semilla por compatibilidad con herramientas externas.
    app.state.workspace_service = service_context.create_service()

    @app.middleware("http")
    async def limit_request_body(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        if request.method in {"POST", "PUT", "PATCH"}:
            raw_length = request.headers.get("content-length")
            if raw_length is not None:
                try:
                    content_length = int(raw_length)
                except ValueError:
                    return JSONResponse(
                        status_code=400, content={"detail": "Content-Length inválido."}
                    )
                if content_length > MAX_HTTP_BODY_BYTES:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": "El cuerpo de la solicitud es demasiado grande."},
                    )
        return await call_next(request)

    app.include_router(health_router)
    app.include_router(companies_router)
    app.include_router(charts_router)
    app.include_router(exports_router)
    app.include_router(revisions_router)
    return app
