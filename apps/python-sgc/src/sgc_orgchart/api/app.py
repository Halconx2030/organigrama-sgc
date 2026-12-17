"""Fábrica de aplicación FastAPI con OpenAPI 3.1 y persistencia SQLAlchemy."""

from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from sgc_orgchart.application.services import WorkspaceServiceContext
from sgc_orgchart.config import Settings, get_settings
from sgc_orgchart.infrastructure import (
    BackupManager,
    SqlAlchemyWorkspaceRepository,
    create_db_engine,
    create_session_factory,
    resolve_backup_dir,
)

from .routes_charts import router as charts_router
from .routes_companies import router as companies_router
from .routes_exports import router as exports_router
from .routes_health import router as health_router
from .routes_revisions import router as revisions_router

MAX_HTTP_BODY_BYTES = 16 * 1024 * 1024
MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
LOCAL_ORIGIN_REGEX = r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$"


def allowed_local_origin(origin: str) -> bool:
    """Indica si un origen HTTP pertenece a loopback local (cualquier puerto)."""
    parsed = urlsplit(origin)
    return parsed.scheme in {"http", "https"} and (parsed.hostname or "") in LOCAL_HOSTS


def _request_origin(request: Request) -> str | None:
    origin = request.headers.get("origin")
    if origin:
        return origin.strip()
    referer = request.headers.get("referer")
    if referer:
        parsed = urlsplit(referer.strip())
        if parsed.scheme and parsed.netloc:
            return f"{parsed.scheme}://{parsed.netloc}"
    return None


def create_api_app(settings: Settings | None = None) -> FastAPI:
    """Construye la instancia FastAPI configurada y con el esquema inicializado."""
    cfg = settings or get_settings()
    engine = create_db_engine(cfg.database_url)
    session_factory = create_session_factory(engine)
    repo = SqlAlchemyWorkspaceRepository(session_factory)
    repo.ensure_schema()
    backups = BackupManager(resolve_backup_dir(cfg.backup_dir, cfg.database_url))
    service_context = WorkspaceServiceContext(repo, backups=backups)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        yield
        repo.dispose()
        engine.dispose()

    app = FastAPI(
        title="SGC Org Chart Editor API",
        version="2.1.0",
        description="API REST Multi-Empresa para el Editor de Organigrama SGC (OpenAPI 3.1).",
        lifespan=lifespan,
    )
    app.state.workspace_repo = repo
    app.state.service_context = service_context
    # Mantiene una instancia semilla por compatibilidad con herramientas externas.
    app.state.workspace_service = service_context.create_service()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[],
        allow_origin_regex=LOCAL_ORIGIN_REGEX,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def validate_local_mutation(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        if request.method in MUTATING_METHODS:
            origin = _request_origin(request)
            if origin and origin.lower() != "null" and not allowed_local_origin(origin):
                return JSONResponse(status_code=403, content={"detail": "Origen no permitido."})
            if cfg.api_token and request.headers.get("x-sgc-token") != cfg.api_token:
                return JSONResponse(
                    status_code=401,
                    content={"detail": "Token de API inválido o ausente."},
                )
        return await call_next(request)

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
