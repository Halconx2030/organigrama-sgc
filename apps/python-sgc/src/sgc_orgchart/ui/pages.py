"""Página principal NiceGUI; las vistas viven en `sgc_orgchart.ui.views`.

`register_pages` se mantiene en este módulo porque el reinicio de globals de NiceGUI
en pruebas elimina módulos según `route.__module__`; la página debe pertenecer aquí.
"""

from __future__ import annotations

from nicegui import ui as ui  # reexportado para pruebas que parchean ui.notify

from sgc_orgchart.application.services import WorkspaceServiceContext

from .a4_preview import build_a4_document_html
from .theme import A4_CSS
from .views import (
    ALLOWED_UPLOAD_SUFFIXES,
    MAX_EXCEL_UPLOAD_BYTES,
    MAX_JSON_UPLOAD_BYTES,
    _add_version_draft,
    _handle_upload,
    _on_svg_node_click,
    _open_company_dialog,
    _open_confirm_dialog,
    _open_meta_dialog,
    _open_rename_chart_dialog,
    _render_context_selectors,
    _render_header_actions,
    _render_hierarchy_controls,
    _render_inspector_content,
    _request_delete_chart,
    _run_refresh,
)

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


def register_pages(context: WorkspaceServiceContext) -> None:
    """Registra la página principal; cada cliente NiceGUI recibe su propio servicio."""

    @ui.page("/")
    def index_page() -> None:
        service = context.create_service()
        ui.add_head_html(f"<style>{A4_CSS}</style>")
        zoom_state = {"value": 0.85}

        preview_container: ui.html | None = None
        company_select: ui.select | None = None
        chart_select: ui.select | None = None
        delete_chart_btn: ui.button | None = None
        zoom_label: ui.label | None = None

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
            if preview_container is not None:
                preview_container.content = build_a4_document_html(
                    service.active_chart.orgTree,
                    service.active_chart.docMeta,
                    service.selected_node_id,
                    service.active_company.theme,
                )
                preview_container.style(
                    f"transform: scale({zoom_state['value']}); transform-origin: top center;"
                )
            inspector_panel.refresh()

        ui.on("sgc_select_node", lambda e: _on_svg_node_click(e, service, refresh_all))

        with ui.header().classes(
            "no-print bg-slate-900 text-white px-4 py-2 items-center justify-between"
        ):
            with ui.row().classes("items-center gap-3"):
                ui.label("SGC").classes("bg-sky-500 font-extrabold px-2.5 py-1 rounded text-base")
                ui.label("Gestor de Organigrama SGC (Python)").classes("font-bold text-sm")

            company_select, chart_select, delete_chart_btn = _render_context_selectors(
                service, refresh_all
            )

            zoom_label = _render_header_actions(service, zoom_state, refresh_all)

        with ui.row().classes("w-full h-[calc(100vh-56px)] no-wrap overflow-hidden"):
            inspector_panel()
            with ui.column().classes("flex-1 h-full bg-slate-200 p-6 overflow-auto items-center"):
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
