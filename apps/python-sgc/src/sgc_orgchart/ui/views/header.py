"""Acciones de cabecera: zoom, deshacer/rehacer y exportaciones."""

from __future__ import annotations

from collections.abc import Callable

from nicegui import events, ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.exporters import export_to_excel, export_to_pdf, export_to_png, export_to_svg

from .actions import _run_refresh
from .dialogs import (
    _open_company_dialog,
    _open_confirm_dialog,
    _open_meta_dialog,
    _open_rename_chart_dialog,
)


def _render_header_actions(
    service: OrgChartWorkspaceService,
    zoom_state: dict[str, float],
    on_refresh: Callable[[], None],
) -> ui.label:
    with ui.row().classes("items-center gap-1.5"):
        ui.button(
            "-",
            on_click=lambda: _run_refresh(
                lambda: zoom_state.update({"value": max(0.4, zoom_state["value"] - 0.1)}),
                on_refresh,
            ),
        ).props('dense flat text-color="white"')
        zoom_label = ui.label("85%").classes("text-xs font-mono text-white px-1")
        ui.button(
            "+",
            on_click=lambda: _run_refresh(
                lambda: zoom_state.update({"value": min(1.4, zoom_state["value"] + 0.1)}),
                on_refresh,
            ),
        ).props('dense flat text-color="white"')
        ui.button(
            "Ajustar",
            on_click=lambda: _run_refresh(
                lambda: zoom_state.update({"value": 0.85}),
                on_refresh,
            ),
        ).props('dense flat text-color="light-blue-3"')

        def handle_undo() -> None:
            if _run_refresh(service.undo, on_refresh):
                ui.notify("Cambio deshecho")

        def handle_redo() -> None:
            if _run_refresh(service.redo, on_refresh):
                ui.notify("Cambio rehecho")

        ui.button("Deshacer", color="white", on_click=handle_undo).props("dense outline")
        ui.button("Rehacer", color="white", on_click=handle_redo).props("dense outline")
        ui.button(
            "Datos SGC",
            color="blue-grey-7",
            on_click=lambda: _open_meta_dialog(service, on_refresh),
        ).props("dense")
        ui.button(
            "Restaurar Base",
            color="red-9",
            on_click=lambda: _open_confirm_dialog(
                "Restaurar estructura base",
                "¿Deseas restaurar el organigrama original y los datos SGC de fábrica?",
                lambda: _run_refresh(service.reset_active_chart, on_refresh),
            ),
        ).props("dense")
        ui.button(
            "SVG",
            color="green-7",
            on_click=lambda: ui.download(
                export_to_svg(service.active_chart.orgTree, service.active_company.theme),
                f"organigrama_v{service.active_chart.docMeta.version}.svg",
            ),
        ).props("dense")
        ui.button(
            "PNG",
            color="green-7",
            on_click=lambda: ui.download(
                export_to_png(service.active_chart.orgTree, service.active_company.theme),
                f"organigrama_v{service.active_chart.docMeta.version}.png",
            ),
        ).props("dense")
        ui.button(
            "Excel",
            color="teal-7",
            on_click=lambda: ui.download(
                export_to_excel(service.active_company, service.active_chart),
                f"organigrama_v{service.active_chart.docMeta.version}.xlsx",
            ),
        ).props("dense")
        ui.button(
            "Exportar PDF",
            color="light-blue-7",
            on_click=lambda: ui.download(
                export_to_pdf(
                    service.active_chart.orgTree,
                    service.active_chart.docMeta,
                    service.active_company.theme,
                ),
                f"organigrama_v{service.active_chart.docMeta.version}.pdf",
            ),
        ).props("dense")
    return zoom_label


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

    with ui.row().classes("items-center gap-2"):
        company_select = (
            ui.select(
                options={c.companyId: c.name for c in service.workspace.companies},
                value=service.active_company.companyId,
                on_change=on_change_company,
            )
            .props("dense dark outlined")
            .classes("w-40")
        )
        ui.button(
            "Empresas",
            color="blue-grey-7",
            on_click=lambda: _open_company_dialog(service, on_refresh),
        ).props("dense")
        chart_select = (
            ui.select(
                options={ch.chartId: ch.name for ch in service.active_company.charts},
                value=service.active_chart.chartId,
                on_change=on_change_chart,
            )
            .props("dense dark outlined")
            .classes("w-44")
        )
        ui.button(
            "+",
            color="light-blue-7",
            on_click=lambda: _run_refresh(
                lambda: service.create_chart_entry(
                    f"Organigrama {len(service.active_company.charts) + 1}"
                ),
                on_refresh,
            ),
        ).props("dense")
        ui.button(
            "Renombrar",
            color="blue-grey-7",
            on_click=lambda: _open_rename_chart_dialog(service, on_refresh),
        ).props("dense")
        delete_chart_btn = ui.button(
            "Borrar",
            color="red-8",
            on_click=lambda: _request_delete_chart(service, on_refresh),
        ).props("dense")
        delete_chart_btn.set_enabled(len(service.active_company.charts) > 1)
    return company_select, chart_select, delete_chart_btn
