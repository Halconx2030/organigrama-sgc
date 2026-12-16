"""Pruebas del gestor de respaldos automáticos rotativos en disco."""

from __future__ import annotations

import time
from pathlib import Path

from sgc_orgchart.domain import create_default_workspace
from sgc_orgchart.infrastructure.backups import BackupManager, resolve_backup_dir


def test_resolve_backup_dir_prefers_explicit_and_derives_local_paths(tmp_path: Path) -> None:
    explicit = tmp_path / "personalizados"
    assert resolve_backup_dir(str(explicit), "sqlite:///ignorado.db") == explicit

    db_path = tmp_path / "data" / "sgc.db"
    derived = resolve_backup_dir("", f"sqlite:///{db_path.as_posix()}")
    assert derived == db_path.parent / "backups"

    memory = resolve_backup_dir("", "sqlite:///:memory:")
    assert memory.name == "sgc-orgchart-backups"

    remote = resolve_backup_dir("", "postgresql://localhost/sgc")
    assert remote == Path("data") / "backups"


def test_backup_manager_creates_rotates_lists_reads_and_restores(tmp_path: Path) -> None:
    manager = BackupManager(tmp_path / "backups", max_backups=2)
    workspace = create_default_workspace()

    assert manager.list_backups() == ()
    assert manager.read_backup("inexistente") is None
    assert manager.load_workspace("inexistente") is None
    assert manager.resolve_path("../fuera.json") is None
    assert manager.resolve_path("invalido/con/slash") is None

    first = manager.create_backup(workspace, "before-reset")
    time.sleep(0.002)
    second = manager.create_backup(workspace, "before-import")
    time.sleep(0.002)
    third = manager.create_backup(workspace, "manual")

    entries = manager.list_backups()
    assert len(entries) == 2
    assert [entry.backup_id for entry in entries] == [third.backup_id, second.backup_id]
    assert entries[0].reason == "manual"
    assert entries[1].reason == "before-import"
    assert not first.path.exists()
    assert third.size_bytes > 0

    assert manager.read_backup(third.backup_id) == third.path.read_bytes()
    assert manager.read_backup(f"{third.backup_id}.json") == third.path.read_bytes()
    loaded = manager.load_workspace(third.backup_id)
    assert loaded == workspace

    corrupt = manager.directory / "backup-20260101-000000-000000-manual.json"
    corrupt.write_text("{json roto", encoding="utf-8")
    assert manager.read_backup(corrupt.name) == b"{json roto"
    assert manager.load_workspace(corrupt.name) is None
