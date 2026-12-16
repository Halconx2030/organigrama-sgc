"""Pruebas de simulación del modal de respaldos automáticos en la UI."""

from __future__ import annotations

import pytest
from nicegui import ui
from nicegui.testing.user import User
from ui_test_helpers import click, click_newest, elements, settle

from sgc_orgchart.application.services import WorkspaceServiceContext
from sgc_orgchart.infrastructure.backups import BackupEntry
from sgc_orgchart.ui.views import backups as backups_view


def _label_texts(user: User) -> list[str]:
    return [str(label.text) for label in elements(user, ui.label)]


def test_backup_label_formats_entry() -> None:
    entry = BackupEntry(
        backup_id="backup-20260101-120000-000000-manual",
        filename="backup-20260101-120000-000000-manual.json",
        created_at="2026-01-01T12:00:00+00:00",
        reason="manual",
        size_bytes=2048,
        path=backups_view.__dict__.get("_unused_path") or __import__("pathlib").Path("."),
    )
    text = backups_view._backup_label(entry)
    assert "manual" in text
    assert "2 KB" in text


async def test_backups_dialog_empty_create_download_restore(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    click(user, "Respaldos automáticos")
    await user.should_see("Aún no hay respaldos automáticos.")
    click_newest(user, "Cerrar")
    await settle()

    click(user, "Restaurar Base")
    await user.should_see("Restaurar estructura base")
    click_newest(user, "Confirmar")
    await settle()

    click(user, "Respaldos automáticos")
    await settle()
    assert any("before-reset" in text for text in _label_texts(user))

    click_newest(user, "Descargar")
    download = await user.download.next()
    assert download.content.startswith(b"{")

    click_newest(user, "Restaurar")
    await user.should_see("Restaurar respaldo")
    click_newest(user, "Confirmar")
    await settle()
    assert any("before-restore" in path.name for path in ui_context.backups.directory.iterdir())


async def test_download_missing_backup_notifies(
    user: User,
    ui_context: WorkspaceServiceContext,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await user.open("/")
    messages: list[tuple[str, object]] = []
    monkeypatch.setattr(
        backups_view.ui,
        "notify",
        lambda message, type=None: messages.append((str(message), type)),  # noqa: A002
    )
    service = ui_context.create_service()
    monkeypatch.setattr(service, "read_backup", lambda _backup_id: None)
    assert user.client is not None
    with user.client:
        backups_view._download_backup(service, "no-existe")
    assert messages == [("Respaldo no encontrado.", "negative")]
