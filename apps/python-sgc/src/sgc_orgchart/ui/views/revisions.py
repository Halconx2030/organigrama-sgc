"""Diálogo modal para comparar y restaurar versiones persistidas del organigrama."""

from __future__ import annotations

from collections.abc import Callable

from nicegui import ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import ChartRevisionEntry, TreeDiff, diff_trees

from .actions import _run_refresh
from .dialogs import _open_confirm_dialog


def _revision_label(revision: ChartRevisionEntry) -> str:
    """Construye la etiqueta legible de una revisión en el selector."""
    return (
        f"#{revision.revisionId} · v{revision.version} · "
        f"{revision.revisionDate} · {revision.description}"
    )


def _render_revision_diff(diff: TreeDiff) -> None:
    """Muestra un resumen visual y coloreado del diff estructural entre versiones."""
    with ui.column().classes(
        "w-full gap-1 max-h-64 overflow-auto border border-slate-200 rounded p-2"
    ):
        if not (diff.added or diff.removed or diff.moved or diff.updated):
            ui.label("Sin cambios estructurales entre la versión base y la actual.").classes(
                "text-xs text-slate-600"
            )
            return
        if diff.added:
            ui.label("Añadidos: " + ", ".join(node.title for node in diff.added)).props(
                "role=status"
            ).classes("text-xs font-medium text-emerald-700")
        if diff.removed:
            ui.label("Eliminados: " + ", ".join(node.title for node in diff.removed)).props(
                "role=status"
            ).classes("text-xs font-medium text-rose-700")
        if diff.moved:
            moved_list = ", ".join(
                f"{item.id} ({item.fromParent or '—'} → {item.toParent or '—'})"
                for item in diff.moved
            )
            ui.label("Movidos: " + moved_list).props("role=status").classes(
                "text-xs font-medium text-amber-700"
            )
        if diff.updated:
            updated_list = ", ".join(
                f"{item.id} ({', '.join(item.fields)})" for item in diff.updated
            )
            ui.label("Modificados: " + updated_list).props("role=status").classes(
                "text-xs font-medium text-amber-700"
            )


def _restore_revision(
    service: OrgChartWorkspaceService,
    revision_id: int,
    on_refresh: Callable[[], None],
) -> None:
    """Restaura una revisión persistida manteniendo el paso en el historial."""
    if _run_refresh(lambda: service.restore_revision(revision_id), on_refresh):
        ui.notify("Versión restaurada")


def _build_revisions_body(
    dlg: ui.dialog,
    service: OrgChartWorkspaceService,
    revisions: tuple[ChartRevisionEntry, ...],
    on_refresh: Callable[[], None],
) -> None:
    """Construye el contenido del modal de comparación de versiones."""
    if not revisions:
        ui.label("Aún no hay versiones con contenido guardado para comparar.").classes(
            "text-xs text-slate-600"
        )
        with ui.row().classes("w-full justify-end gap-2 mt-2"):
            ui.button("Cerrar", color="blue-grey-7", on_click=dlg.close).props("outline")
        return

    by_id = {str(revision.revisionId): revision for revision in revisions}
    options = {rid: _revision_label(revision) for rid, revision in by_id.items()}
    selector = (
        ui.select(
            options=options,
            value=str(revisions[-1].revisionId),
            label="Versión base",
        )
        .props('aria-label="Versión base"')
        .classes("w-full")
    )

    @ui.refreshable
    def diff_box() -> None:
        selected = by_id.get(str(selector.value or ""))
        if selected is None or selected.orgTree is None:
            return
        _render_revision_diff(diff_trees(selected.orgTree, service.active_chart.orgTree))

    selector.on_value_change(lambda _e: diff_box.refresh())
    diff_box()

    def confirm_restore() -> None:
        selected = by_id.get(str(selector.value or ""))
        if selected is None:
            return
        revision_id = selected.revisionId
        dlg.close()
        _open_confirm_dialog(
            "Restaurar versión",
            f"¿Deseas restaurar la versión #{revision_id} (v{selected.version})? "
            "Podrás deshacer el cambio.",
            lambda: _restore_revision(service, revision_id, on_refresh),
        )

    with ui.row().classes("w-full justify-end gap-2 mt-2"):
        ui.button("Cancelar", color="blue-grey-7", on_click=dlg.close).props("outline")
        ui.button("Restaurar esta versión", color="amber-8", on_click=confirm_restore)


def _open_revisions_dialog(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    """Abre el modal de comparación de versiones de contenido del organigrama activo."""
    revisions = tuple(
        revision
        for revision in service.list_chart_revisions(
            service.active_company.companyId,
            service.active_chart.chartId,
        )
        if revision.orgTree is not None and revision.docMeta is not None
    )
    with ui.dialog().props('aria-label="Comparar versiones"') as dlg, ui.card().classes(
        "w-[640px] max-w-full max-h-[85vh] overflow-auto gap-2"
    ):
        ui.label("Comparar versiones").classes("text-base font-bold text-slate-800")
        _build_revisions_body(dlg, service, revisions, on_refresh)
    dlg.open()
