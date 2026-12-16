"""Diálogo modal para listar, descargar y restaurar respaldos automáticos."""

from __future__ import annotations

from collections.abc import Callable

from nicegui import ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.infrastructure.backups import BackupEntry

from .actions import _run_refresh
from .dialogs import _open_confirm_dialog


def _backup_label(entry: BackupEntry) -> str:
    """Construye la etiqueta legible de un respaldo en la lista."""
    size_kb = max(1, round(entry.size_bytes / 1024))
    return f"{entry.created_at} · {entry.reason} · {size_kb} KB"


def _download_backup(service: OrgChartWorkspaceService, backup_id: str) -> None:
    """Descarga el contenido JSON de un respaldo o notifica si no existe."""
    payload = service.read_backup(backup_id)
    if payload is None:
        ui.notify("Respaldo no encontrado.", type="negative")
        return
    ui.download(payload, f"{backup_id}.json")


def _restore_backup_action(
    service: OrgChartWorkspaceService,
    backup_id: str,
    on_refresh: Callable[[], None],
) -> None:
    """Restaura un respaldo y notifica el resultado."""
    if _run_refresh(lambda: service.restore_backup(backup_id), on_refresh):
        ui.notify("Respaldo restaurado")


def _build_backups_body(
    dlg: ui.dialog,
    service: OrgChartWorkspaceService,
    entries: tuple[BackupEntry, ...],
    on_refresh: Callable[[], None],
) -> None:
    """Construye la lista de respaldos o el estado vacío del modal."""
    if not entries:
        ui.label("Aún no hay respaldos automáticos.").classes("text-xs text-slate-600")
        with ui.row().classes("w-full justify-end gap-2 mt-2"):
            ui.button("Cerrar", color="blue-grey-7", on_click=dlg.close).props("outline")
        return

    for entry in entries:
        backup_id = entry.backup_id

        def confirm_restore(target_id: str = backup_id) -> None:
            dlg.close()
            _open_confirm_dialog(
                "Restaurar respaldo",
                f"¿Deseas restaurar el respaldo {target_id}? "
                "El estado actual se respaldará antes de restaurar.",
                lambda: _restore_backup_action(service, target_id, on_refresh),
            )

        with ui.row().classes("w-full items-center justify-between border rounded p-2 gap-2"):
            ui.label(_backup_label(entry)).classes("text-xs text-slate-700 break-all")
            with ui.row().classes("gap-1"):
                ui.button(
                    "Descargar",
                    color="blue-grey-7",
                    on_click=lambda bid=backup_id: _download_backup(service, bid),
                ).props("dense outline")
                ui.button("Restaurar", color="amber-8", on_click=confirm_restore).props(
                    "dense outline"
                )

    with ui.row().classes("w-full justify-end gap-2 mt-2"):
        ui.button("Cerrar", color="blue-grey-7", on_click=dlg.close).props("outline")


def _open_backups_dialog(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    """Abre el modal de respaldos automáticos disponibles."""
    entries = service.list_backups()
    with ui.dialog().props('aria-label="Respaldos automáticos"') as dlg, ui.card().classes(
        "w-[560px] max-w-full max-h-[85vh] overflow-auto gap-2"
    ):
        ui.label("Respaldos automáticos").classes("text-base font-bold text-slate-800")
        _build_backups_body(dlg, service, entries, on_refresh)
    dlg.open()
