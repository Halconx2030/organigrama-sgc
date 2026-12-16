"""Pruebas de integración entre servicios y respaldos automáticos rotativos."""

from __future__ import annotations

from pathlib import Path

import pytest

from sgc_orgchart.application import OrgChartWorkspaceService
from sgc_orgchart.domain import EntityNotFoundError
from sgc_orgchart.infrastructure import (
    BackupManager,
    SqlAlchemyWorkspaceRepository,
    create_db_engine,
    create_session_factory,
)


def _build_service(
    tmp_path: Path,
    backups: BackupManager | None,
) -> tuple[SqlAlchemyWorkspaceRepository, OrgChartWorkspaceService]:
    engine = create_db_engine("sqlite:///:memory:")
    repo = SqlAlchemyWorkspaceRepository(create_session_factory(engine))
    repo.ensure_schema()
    return repo, OrgChartWorkspaceService(repo, backups=backups)


def test_service_creates_backups_on_destructive_operations_and_restores(tmp_path: Path) -> None:
    backups = BackupManager(tmp_path / "backups", max_backups=4)
    repo, service = _build_service(tmp_path, backups)
    try:
        original = service.active_chart.orgTree
        modified = original.model_copy(update={"title": "GERENCIA MODIFICADA"})
        service.replace_active_chart(modified)
        after_replace = service.list_backups()
        assert after_replace
        assert after_replace[0].reason == "before-replace"
        assert service.read_backup(after_replace[0].backup_id) is not None

        service.restore_backup(after_replace[0].backup_id)
        assert service.active_chart.orgTree.title == original.title
        assert service.list_backups()[0].reason == "before-restore"

        service.replace_workspace(service.workspace)
        assert service.list_backups()[0].reason == "before-import"

        service.reset_active_chart()
        assert service.list_backups()[0].reason == "before-reset"

        with pytest.raises(EntityNotFoundError):
            service.restore_backup("no-existe")
    finally:
        repo.dispose()


def test_service_without_backup_manager_is_tolerant(tmp_path: Path) -> None:
    repo, service = _build_service(tmp_path, None)
    try:
        assert service.list_backups() == ()
        assert service.read_backup("cualquiera") is None
        with pytest.raises(EntityNotFoundError):
            service.restore_backup("cualquiera")
        service.replace_active_chart(service.active_chart.orgTree)
    finally:
        repo.dispose()
