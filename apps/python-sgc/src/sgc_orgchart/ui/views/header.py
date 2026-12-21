"""Acciones de cabecera agrupadas en menús: Archivo, Exportar y Ver."""

from __future__ import annotations

import logging
from collections.abc import Callable

from nicegui import events, ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.exporters import export_to_excel, export_to_pdf, export_to_png, export_to_svg
from sgc_orgchart.infrastructure.json_io import export_chart_v1_json, export_workspace_json

from ..search import focus_search_input
from .actions import _run_refresh
from .backups import _open_backups_dialog
from .dialogs import (
    _open_company_dialog,
    _open_confirm_dialog,
    _open_meta_dialog,
    _open_new_chart_dialog,
    _open_rename_chart_dialog,
)

logger = logging.getLogger(__name__)

SAVE_STATUS_LABELS = {
    "saved": "Guardado ✓",
    "saving": "Guardando…",
    "error": "Error al guardar",
}


def save_status_text(status: str) -> str:
    """Traduce el estado de persistencia del servicio a texto visible."""
    return SAVE_STATUS_LABELS.get(status, SAVE_STATUS_LABELS["error"])


def _render_save_status(service: OrgChartWorkspaceService) -> ui.label:
    return (
        ui.label(save_status_text(service.save_status))
        .props('id=saveStatus role=status aria-live=polite')
        .classes("text-xs font-medium text-slate-100 px-1")
    )


def _update_save_status(label: ui.label, service: OrgChartWorkspaceService) -> None:
    label.text = save_status_text(service.save_status)
    label.update()


def _menu_action(menu: ui.menu, action: Callable[[], object]) -> Callable[[], None]:
    def handler() -> None:
        menu.close()
        action()

    return handler


def _trigger_import_dialog() -> None:
    try:
        ui.run_javascript(
            "document.querySelector('[data-import-upload] input[type=file]')?.click();"
        )
    except Exception:  # noqa: BLE001 - sin navegador en simulación
        logger.debug("No se pudo abrir el selector de importación")


def _handle_undo(service: OrgChartWorkspaceService, on_refresh: Callable[[], None]) -> None:
    if _run_refresh(service.undo, on_refresh):
        ui.notify("Cambio deshecho")


def _handle_redo(service: OrgChartWorkspaceService, on_refresh: Callable[[], None]) -> None:
    if _run_refresh(service.redo, on_refresh):
        ui.notify("Cambio rehecho")


def _download_svg(service: OrgChartWorkspaceService) -> None:
    ui.download(
        export_to_svg(service.active_chart.orgTree, service.active_company.theme),
        f"organigrama_v{service.active_chart.docMeta.version}.svg",
    )


def _download_png(service: OrgChartWorkspaceService) -> None:
    ui.download(
        export_to_png(service.active_chart.orgTree, service.active_company.theme),
        f"organigrama_v{service.active_chart.docMeta.version}.png",
    )


def _download_excel(service: OrgChartWorkspaceService) -> None:
    ui.download(
        export_to_excel(service.active_company, service.active_chart),
        f"organigrama_v{service.active_chart.docMeta.version}.xlsx",
    )


def _download_pdf(service: OrgChartWorkspaceService) -> None:
    ui.download(
        export_to_pdf(
            service.active_chart.orgTree,
            service.active_chart.docMeta,
            service.active_company.theme,
        ),
        f"organigrama_v{service.active_chart.docMeta.version}.pdf",
    )


def _download_chart_json(service: OrgChartWorkspaceService) -> None:
    ui.download(
        export_chart_v1_json(
            service.active_chart.orgTree,
            service.active_chart.docMeta,
        ).encode("utf-8"),
        f"organigrama_v{service.active_chart.docMeta.version}.json",
    )


def _download_workspace_json(service: OrgChartWorkspaceService) -> None:
    ui.download(
        export_workspace_json(service.workspace).encode("utf-8"),
        "sgc_workspace.sgc-workspace.json",
    )


def _render_archive_menu(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    def restore_base() -> None:
        _open_confirm_dialog(
            "Restaurar estructura base",
            "¿Deseas restaurar el organigrama original y los datos SGC de fábrica?",
            lambda: _run_refresh(service.reset_active_chart, on_refresh),
        )

    def open_meta() -> None:
        _open_meta_dialog(service, on_refresh)

    with ui.button("Archivo", color="blue-grey-7", icon="folder").props(
        "dense aria-haspopup=menu aria-label='Menú Archivo'"
    ):
        with ui.menu().props("role=menu aria-label='Archivo'") as archivo_menu:
            ui.button(
                "Importar JSON / Excel",
                on_click=_menu_action(archivo_menu, _trigger_import_dialog),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "Guardar JSON",
                on_click=_menu_action(archivo_menu, lambda: _download_chart_json(service)),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "Respaldo Multi",
                on_click=_menu_action(archivo_menu, lambda: _download_workspace_json(service)),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "Respaldos automáticos",
                on_click=_menu_action(
                    archivo_menu, lambda: _open_backups_dialog(service, on_refresh)
                ),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "Restaurar Base",
                color="red-9",
                on_click=_menu_action(archivo_menu, restore_base),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "Datos SGC",
                on_click=_menu_action(archivo_menu, open_meta),
            ).props("dense flat no-caps align=left").classes("w-full")


def _render_export_menu(service: OrgChartWorkspaceService) -> None:
    with ui.button("Exportar", color="green-7", icon="download").props(
        "dense aria-haspopup=menu aria-label='Menú Exportar'"
    ):
        with ui.menu().props("role=menu aria-label='Exportar'") as exportar_menu:
            ui.button(
                "SVG",
                color="green-7",
                on_click=_menu_action(exportar_menu, lambda: _download_svg(service)),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "PNG",
                color="green-7",
                on_click=_menu_action(exportar_menu, lambda: _download_png(service)),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "Excel",
                color="teal-7",
                on_click=_menu_action(exportar_menu, lambda: _download_excel(service)),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "Exportar PDF",
                color="light-blue-7",
                on_click=_menu_action(exportar_menu, lambda: _download_pdf(service)),
            ).props("dense flat no-caps align=left").classes("w-full")


def _render_view_menu(
    zoom_state: dict[str, float],
    on_refresh: Callable[[], None],
    on_toggle_collapse: Callable[[], None] | None = None,
    on_expand_all: Callable[[], None] | None = None,
    on_collapse_all: Callable[[], None] | None = None,
    on_open_revisions: Callable[[], None] | None = None,
    on_reset_positions: Callable[[], None] | None = None,
) -> ui.label:
    def zoom_out() -> None:
        _run_refresh(
            lambda: zoom_state.update({"value": max(0.4, zoom_state["value"] - 0.1)}),
            on_refresh,
        )

    def zoom_in() -> None:
        _run_refresh(
            lambda: zoom_state.update({"value": min(1.4, zoom_state["value"] + 0.1)}),
            on_refresh,
        )

    def zoom_reset() -> None:
        _run_refresh(
            lambda: zoom_state.update({"value": 0.85}),
            on_refresh,
        )

    with ui.button("Ver", color="blue-grey-7", icon="visibility").props(
        "dense aria-haspopup=menu aria-label='Menú Ver'"
    ):
        with ui.menu().props("role=menu aria-label='Ver'") as ver_menu:
            with ui.row().classes("items-center gap-1 px-2"):
                ui.button(
                    "-",
                    on_click=_menu_action(ver_menu, zoom_out),
                ).props('dense flat aria-label="Reducir zoom"')
                zoom_label = ui.label("85%").classes(
                    "text-xs font-mono text-slate-900 px-1"
                )
                ui.button(
                    "+",
                    on_click=_menu_action(ver_menu, zoom_in),
                ).props('dense flat aria-label="Aumentar zoom"')
            ui.button(
                "Ajustar",
                on_click=_menu_action(ver_menu, zoom_reset),
            ).props("dense flat no-caps align=left").classes("w-full")
            ui.button(
                "Buscar",
                on_click=_menu_action(ver_menu, focus_search_input),
            ).props("dense flat no-caps align=left").classes("w-full")
            if on_open_revisions is not None:
                ui.button(
                    "Comparar versiones",
                    on_click=_menu_action(ver_menu, on_open_revisions),
                ).props("dense flat no-caps align=left").classes("w-full")
            if on_toggle_collapse is not None:
                ui.button(
                    "Colapsar rama",
                    on_click=_menu_action(ver_menu, on_toggle_collapse),
                ).props("dense flat no-caps align=left").classes("w-full")
            if on_expand_all is not None:
                ui.button(
                    "Expandir todo",
                    on_click=_menu_action(ver_menu, on_expand_all),
                ).props("dense flat no-caps align=left").classes("w-full")
            if on_collapse_all is not None:
                ui.button(
                    "Colapsar todo",
                    on_click=_menu_action(ver_menu, on_collapse_all),
                ).props("dense flat no-caps align=left").classes("w-full")
            if on_reset_positions is not None:
                ui.button(
                    "Restablecer posiciones",
                    on_click=_menu_action(ver_menu, on_reset_positions),
                ).props("dense flat no-caps align=left").classes("w-full")
    return zoom_label


def _render_header_actions(
    service: OrgChartWorkspaceService,
    zoom_state: dict[str, float],
    on_refresh: Callable[[], None],
    on_toggle_collapse: Callable[[], None] | None = None,
    on_expand_all: Callable[[], None] | None = None,
    on_collapse_all: Callable[[], None] | None = None,
    on_open_revisions: Callable[[], None] | None = None,
    on_reset_positions: Callable[[], None] | None = None,
    on_open_review: Callable[[], None] | None = None,
) -> ui.label:
    with ui.row().classes("items-center gap-1.5 flex-wrap min-w-0"):
        ui.button(
            "Deshacer",
            color="white",
            on_click=lambda: _handle_undo(service, on_refresh),
        ).props("dense outline aria-label='Deshacer último cambio'")
        ui.button(
            "Rehacer",
            color="white",
            on_click=lambda: _handle_redo(service, on_refresh),
        ).props("dense outline aria-label='Rehacer cambio deshecho'")
        if on_open_review is not None:
            ui.button(
                "Revisar",
                icon="fact_check",
                color="blue-grey-7",
                on_click=on_open_review,
            ).props("dense aria-label='Revisar calidad documental'")
        ui.button(
            "Exportar PDF",
            color="light-blue-7",
            on_click=lambda: _download_pdf(service),
        ).props("dense aria-label='Exportar PDF A4'")
        _render_archive_menu(service, on_refresh)
        _render_export_menu(service)
        return _render_view_menu(
            zoom_state,
            on_refresh,
            on_toggle_collapse,
            on_expand_all,
            on_collapse_all,
            on_open_revisions,
            on_reset_positions,
        )


def _request_delete_chart(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    active_chart = service.active_chart
    _open_confirm_dialog(
        "Eliminar organigrama",
        f'¿Seguro que deseas eliminar "{active_chart.name}"?',
        lambda: _run_refresh(
            lambda: service.delete_chart_entry(active_chart.chartId),
            on_refresh,
        ),
    )


def _duplicate_active_chart(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    """Duplica el organigrama activo con IDs nuevos y notifica el resultado."""
    if _run_refresh(
        lambda: service.duplicate_chart_entry(service.active_chart.chartId), on_refresh
    ):
        ui.notify("Organigrama duplicado")


def _render_context_selectors(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> tuple[ui.select, ui.select, ui.button]:
    def on_change_company(e: events.ValueChangeEventArguments[object]) -> None:
        next_cid = str(e.value)
        if next_cid and next_cid != service.active_company.companyId:
            _run_refresh(lambda: service.select_company(next_cid), on_refresh)

    def on_change_chart(e: events.ValueChangeEventArguments[object]) -> None:
        next_chid = str(e.value)
        if next_chid and next_chid != service.active_chart.chartId:
            _run_refresh(lambda: service.select_chart(next_chid), on_refresh)

    with ui.row().classes("items-center gap-2 flex-wrap min-w-0"):
        company_select = (
            ui.select(
                options={c.companyId: c.name for c in service.workspace.companies},
                value=service.active_company.companyId,
                on_change=on_change_company,
            )
            .props('dense dark outlined aria-label="Empresa activa"')
            .classes("w-40")
        )
        ui.button(
            "Empresas",
            color="blue-grey-7",
            on_click=lambda: _open_company_dialog(service, on_refresh),
        ).props("dense aria-label='Gestionar empresas'")
        chart_select = (
            ui.select(
                options={ch.chartId: ch.name for ch in service.active_company.charts},
                value=service.active_chart.chartId,
                on_change=on_change_chart,
            )
            .props('dense dark outlined aria-label="Organigrama activo"')
            .classes("w-44")
        )
        ui.button(
            "+",
            color="light-blue-7",
            on_click=lambda: _open_new_chart_dialog(service, on_refresh),
        ).props("dense aria-label='Nuevo organigrama'")
        ui.button(
            "Duplicar",
            color="blue-grey-7",
            on_click=lambda: _duplicate_active_chart(service, on_refresh),
        ).props("dense aria-label='Duplicar organigrama'")
        ui.button(
            "Renombrar",
            color="blue-grey-7",
            on_click=lambda: _open_rename_chart_dialog(service, on_refresh),
        ).props("dense aria-label='Renombrar organigrama'")
        delete_chart_btn = ui.button(
            "Borrar",
            color="red-8",
            on_click=lambda: _request_delete_chart(service, on_refresh),
        ).props("dense aria-label='Borrar organigrama'")
        delete_chart_btn.set_enabled(len(service.active_company.charts) > 1)
    return company_select, chart_select, delete_chart_btn
