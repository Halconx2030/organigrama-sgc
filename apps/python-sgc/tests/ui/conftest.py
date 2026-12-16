"""Fixtures de simulación NiceGUI para probar la página principal offline."""

from collections.abc import AsyncGenerator, Iterator

import httpx2
import pytest
from nicegui import core
from nicegui.testing.general import nicegui_reset_globals, prepare_simulation
from nicegui.testing.user import User

from sgc_orgchart.application.services import WorkspaceServiceContext
from sgc_orgchart.config import Settings
from sgc_orgchart.infrastructure import (
    BackupManager,
    SqlAlchemyWorkspaceRepository,
    create_db_engine,
    create_session_factory,
)
from sgc_orgchart.ui.pages import register_pages


@pytest.fixture
def ui_context(tmp_path) -> Iterator[WorkspaceServiceContext]:
    """Contexto de servicios respaldado por una base SQLite temporal aislada."""
    settings = Settings(database_url=f"sqlite:///{(tmp_path / 'ui-test.db').as_posix()}")
    engine = create_db_engine(settings.database_url)
    session_factory = create_session_factory(engine)
    repo = SqlAlchemyWorkspaceRepository(session_factory)
    repo.ensure_schema()
    try:
        yield WorkspaceServiceContext(repo, backups=BackupManager(tmp_path / "backups"))
    finally:
        repo.dispose()
        engine.dispose()


@pytest.fixture
async def user(ui_context: WorkspaceServiceContext) -> AsyncGenerator[User, None]:
    """Usuario simulado sobre la página NiceGUI real, con un servicio por cliente."""
    with nicegui_reset_globals():
        prepare_simulation()
        register_pages(ui_context)
        async with core.app.router.lifespan_context(core.app):
            transport = httpx2.ASGITransport(core.app)
            async with httpx2.AsyncClient(transport=transport, base_url="http://test") as client:
                yield User(client)
