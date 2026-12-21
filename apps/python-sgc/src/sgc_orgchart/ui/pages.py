"""Página principal NiceGUI; las vistas viven en `sgc_orgchart.ui.views`.

`register_pages` se mantiene en este módulo porque el reinicio de globals de NiceGUI
en pruebas elimina módulos según `route.__module__`; la página debe pertenecer aquí.
"""

from __future__ import annotations

from collections.abc import Callable

from nicegui import ui as ui  # reexportado para pruebas que parchean ui.notify

from sgc_orgchart.application.services import (
    OrgChartWorkspaceService,
    WorkspaceServiceContext,
)
from sgc_orgchart.domain import tree_has_manual_positions

from .a4_preview import build_a4_document_html
from .collapse import (
    COLLAPSE_SHORTCUT_SCRIPT,
    build_collapse_callbacks,
    expand_ancestors,
)
from .drag import DRAG_NODE_SCRIPT, on_svg_drag_node
from .onboarding import EMPTY_STATE_TEXT, is_empty_tree, render_onboarding_card
from .search import SEARCH_SHORTCUT_SCRIPT, render_search_box
from .theme import A4_CSS
from .views import (
    ALLOWED_UPLOAD_SUFFIXES,
    MAX_EXCEL_UPLOAD_BYTES,
    MAX_JSON_UPLOAD_BYTES,
    _add_version_draft,
    _handle_upload,
    _on_svg_node_click,
    _on_svg_toggle_collapse,
    _open_company_dialog,
    _open_confirm_dialog,
    _open_meta_dialog,
    _open_rename_chart_dialog,
    _open_review_dialog,
    _open_revisions_dialog,
    _render_context_selectors,
    _render_header_actions,
    _render_hierarchy_controls,
    _render_inspector_content,
    _request_delete_chart,
    _run_refresh,
)
from .views.header import _render_save_status, _update_save_status

__all__ = [
    "ALLOWED_UPLOAD_SUFFIXES",
    "MAX_EXCEL_UPLOAD_BYTES",
    "MAX_JSON_UPLOAD_BYTES",
    "_add_version_draft",
    "_handle_upload",
    "_on_svg_node_click",
    "_open_company_dialog",
    "_open_confirm_dialog",
    "_open_meta_dialog",
    "_open_rename_chart_dialog",
    "_render_context_selectors",
    "_render_header_actions",
    "_render_hierarchy_controls",
    "_render_inspector_content",
    "_request_delete_chart",
    "_run_refresh",
    "register_pages",
    "ui",
]


def _notify(message: str) -> None:
    """Notifica dinámicamente para respetar parches de pruebas sobre ui.notify."""
    ui.notify(message)


def _reset_positions_action(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
    notify: Callable[[str], None],
) -> None:
    """Restablece las posiciones manuales del organigrama activo con aviso."""
    if not tree_has_manual_positions(service.active_chart.orgTree):
        notify("No hay posiciones manuales para restablecer.")
        return
    if (_run_refresh(service.reset_node_positions, on_refresh)):
        notify("Posiciones restablecidas")


def _open_review_action(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
    notify: Callable[[str], None],
) -> None:
    """Abre el diálogo «Revisar» sin exponer el reporte como callback de NiceGUI."""
    _open_review_dialog(service, on_refresh, notify=notify)


def register_pages(context: WorkspaceServiceContext) -> None:
    """Registra la página principal; cada cliente NiceGUI recibe su propio servicio."""

    @ui.page("/")
    def index_page() -> None:
        service = context.create_service()
        ui.add_head_html(f"<style>{A4_CSS}</style>")
        ui.add_head_html(SEARCH_SHORTCUT_SCRIPT)
        ui.add_head_html(COLLAPSE_SHORTCUT_SCRIPT)
        ui.add_head_html(DRAG_NODE_SCRIPT)
        zoom_state = {"value": 0.85}
        collapsed_state: dict[str, frozenset[str]] = {"ids": frozenset()}

        preview_container: ui.html | None = None
        company_select: ui.select | None = None
        chart_select: ui.select | None = None
        delete_chart_btn: ui.button | None = None
        zoom_label: ui.label | None = None
        save_status_label: ui.label | None = None
        empty_hint: ui.label | None = None

        @ui.refreshable
        def inspector_panel() -> None:
            _render_inspector_content(service, refresh_all)

        def refresh_all() -> None:
            if company_select is not None:
                company_select.options = {c.companyId: c.name for c in service.workspace.companies}
                company_select.value = service.active_company.companyId
                company_select.update()
            if chart_select is not None:
                chart_select.options = {ch.chartId: ch.name for ch in service.active_company.charts}
                chart_select.value = service.active_chart.chartId
                chart_select.update()
            if delete_chart_btn is not None:
                delete_chart_btn.set_enabled(len(service.active_company.charts) > 1)
            if zoom_label is not None:
                zoom_label.text = f"{round(zoom_state['value'] * 100)}%"
            if save_status_label is not None:
                _update_save_status(save_status_label, service)
            if empty_hint is not None:
                empty_hint.set_visibility(is_empty_tree(service.active_chart.orgTree))
            collapsed_state["ids"] = expand_ancestors(
                collapsed_state["ids"],
                service.active_chart.orgTree,
                service.selected_node_id,
            )
            if preview_container is not None:
                preview_container.content = build_a4_document_html(
                    service.active_chart.orgTree,
                    service.active_chart.docMeta,
                    service.selected_node_id,
                    service.active_company.theme,
                    collapsed_ids=collapsed_state["ids"],
                )
                preview_container.style(
                    f"transform: scale({zoom_state['value']}); transform-origin: top center;"
                )
            inspector_panel.refresh()

        toggle_collapse_node, toggle_selected_collapse, collapse_all_action, expand_all_action = (
            build_collapse_callbacks(service, collapsed_state, refresh_all, _notify)
        )

        ui.on("sgc_select_node", lambda e: _on_svg_node_click(e, service, refresh_all))
        ui.on(
            "sgc_toggle_collapse",
            lambda e: _on_svg_toggle_collapse(e, toggle_collapse_node),
        )
        ui.on(
            "sgc_drag_node",
            lambda e: on_svg_drag_node(e, service, refresh_all, _notify),
        )

        def reset_positions_action() -> None:
            _reset_positions_action(service, refresh_all, _notify)

        with ui.header().classes(
            "no-print bg-slate-900 text-white px-3 py-2 items-center justify-between "
            "flex-wrap gap-2 min-w-0 overflow-x-auto"
        ):
            with ui.row().classes("items-center gap-3 min-w-0 flex-wrap"):
                ui.label("SGC").classes("bg-sky-500 font-extrabold px-2.5 py-1 rounded text-base")
                ui.label("Gestor de Organigrama SGC (Python)").classes("font-bold text-sm")
                save_status_label = _render_save_status(service)

            company_select, chart_select, delete_chart_btn = _render_context_selectors(
                service, refresh_all
            )

            zoom_label = _render_header_actions(
                service,
                zoom_state,
                refresh_all,
                toggle_selected_collapse,
                expand_all_action,
                collapse_all_action,
                lambda: _open_revisions_dialog(service, refresh_all),
                lambda: _reset_positions_action(service, refresh_all, _notify),
                on_open_review=lambda: _open_review_action(service, refresh_all, _notify),
            )

        with ui.row().classes(
            "w-full h-[calc(100vh-56px)] no-wrap overflow-hidden min-w-0"
        ):
            inspector_panel()
            with ui.column().classes(
                "flex-1 h-full bg-slate-200 p-6 overflow-auto items-center min-w-0 gap-3"
            ):
                render_onboarding_card()
                render_search_box(service, refresh_all)
                empty_hint = (
                    ui.label(EMPTY_STATE_TEXT)
                    .props('id=emptyStateHint role=status aria-live=polite')
                    .classes(
                        "no-print w-full max-w-xl bg-amber-50 border border-amber-300 "
                        "text-amber-900 rounded p-3 text-sm font-medium"
                    )
                )
                empty_hint.set_visibility(is_empty_tree(service.active_chart.orgTree))
                preview_container = ui.html(
                    build_a4_document_html(
                        service.active_chart.orgTree,
                        service.active_chart.docMeta,
                        service.selected_node_id,
                        service.active_company.theme,
                    ),
                    sanitize=False,
                )
                preview_container.style(
                    f"transform: scale({zoom_state['value']}); transform-origin: top center;"
                )
