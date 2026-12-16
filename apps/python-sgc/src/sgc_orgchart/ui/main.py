"""Punto de entrada CLI y ejecutable de escritorio para FastAPI + NiceGUI."""

from __future__ import annotations

import argparse
import importlib.util
import multiprocessing
import os
import sys
from pathlib import Path

from nicegui import app as nicegui_app
from nicegui import native, ui

from sgc_orgchart.api.routes_charts import router as charts_router
from sgc_orgchart.api.routes_companies import router as companies_router
from sgc_orgchart.api.routes_exports import router as exports_router
from sgc_orgchart.api.routes_health import router as health_router
from sgc_orgchart.api.routes_revisions import router as revisions_router
from sgc_orgchart.application.services import (
    OrgChartWorkspaceService,
    WorkspaceServiceContext,
)
from sgc_orgchart.config import Settings, get_settings
from sgc_orgchart.infrastructure import (
    BackupManager,
    SqlAlchemyWorkspaceRepository,
    create_db_engine,
    create_session_factory,
    resolve_backup_dir,
)

from .pages import register_pages


def _ensure_stdio() -> None:
    """Redirige stdout/stderr a devnull si el ejecutable corre sin consola (--windowed)."""
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")


def _resolve_settings() -> Settings:
    """Resuelve configuración usando ruta portable junto al .exe cuando está congelado."""
    settings = get_settings()
    if getattr(sys, "frozen", False) and "SGC_DATABASE_URL" not in os.environ:
        exe_dir = Path(sys.executable).resolve().parent
        db_path = exe_dir / "data" / "sgc_orgcharts.db"
        return Settings(database_url=f"sqlite:///{db_path.as_posix()}")
    return settings


def _setup_app(
    settings: Settings,
) -> tuple[SqlAlchemyWorkspaceRepository, OrgChartWorkspaceService]:
    """Inicializa BD, repositorio, servicio y monta rutas REST + páginas NiceGUI."""
    engine = create_db_engine(settings.database_url)
    session_factory = create_session_factory(engine)
    repo = SqlAlchemyWorkspaceRepository(session_factory)
    repo.ensure_schema()
    backups = BackupManager(resolve_backup_dir(settings.backup_dir, settings.database_url))
    context = WorkspaceServiceContext(repo, backups=backups)
    service = context.create_service()

    nicegui_app.state.workspace_repo = repo
    nicegui_app.state.service_context = context
    nicegui_app.state.workspace_service = service
    nicegui_app.on_shutdown(repo.dispose)
    nicegui_app.on_shutdown(engine.dispose)

    nicegui_app.include_router(health_router)
    nicegui_app.include_router(companies_router)
    nicegui_app.include_router(charts_router)
    nicegui_app.include_router(exports_router)
    nicegui_app.include_router(revisions_router)
    register_pages(context)
    return repo, service


def main() -> None:
    """Inicia la aplicación híbrida en modo ventana nativa, web o smoke-test."""
    multiprocessing.freeze_support()
    _ensure_stdio()

    parser = argparse.ArgumentParser(description="Editor de Organigrama SGC")
    parser.add_argument("--mode", choices=["auto", "native", "web"], default="auto")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--no-browser", action="store_true", default=False)
    parser.add_argument("--smoke-test", action="store_true", default=False)
    args = parser.parse_args()

    settings = _resolve_settings()
    repo, service = _setup_app(settings)

    if args.smoke_test:
        repo.check_health()
        import nicegui

        from .inspector_helpers import collect_all_nodes

        static_dir = Path(nicegui.__file__).resolve().parent / "static"
        if not static_dir.exists():
            raise RuntimeError(f"No se encontraron assets de NiceGUI en {static_dir}")
        if importlib.util.find_spec("webview") is None:
            raise RuntimeError("pywebview no está disponible en el entorno empaquetado")
        all_nodes = collect_all_nodes(service.active_chart.orgTree)
        if service.selected_node_id not in all_nodes:
            raise RuntimeError(f"Nodo inicial {service.selected_node_id} ausente en selector")
        print("SMOKE_OK")
        return

    has_webview = importlib.util.find_spec("webview") is not None
    use_native = args.mode == "native" or (args.mode == "auto" and has_webview)
    port = args.port if args.port > 0 else native.find_open_port()

    ui.run(
        native=use_native,
        show=False if args.no_browser else (not use_native),
        host=settings.host,
        port=port,
        window_size=(1360, 860),
        title="Editor de Organigrama SGC",
        reload=False,
        storage_secret="sgc-orgchart-local-offline-secret",
    )


if __name__ == "__main__":
    main()
