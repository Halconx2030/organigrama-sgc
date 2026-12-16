"""Diálogos modales de confirmación, renombre, empresas y datos SGC."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date

from nicegui import ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import (
    CompanyTheme,
    DocumentMeta,
    DomainError,
    VersionEntry,
    list_templates,
)

from .actions import _run_refresh


def _open_confirm_dialog(title: str, message: str, on_confirm: Callable[[], object]) -> None:
    with ui.dialog().props(f'aria-label="{title}"') as dlg, ui.card().classes("w-[400px]"):
        ui.label(title).classes("text-base font-bold text-slate-800")
        ui.label(message).classes("text-xs text-slate-600")

        def handle_confirm() -> None:
            dlg.close()
            on_confirm()

        with ui.row().classes("w-full justify-end gap-2 mt-2"):
            ui.button("Cancelar", color="blue-grey-7", on_click=dlg.close).props("outline")
            ui.button("Confirmar", color="negative", on_click=handle_confirm)
    dlg.open()


def _open_rename_chart_dialog(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    current = service.active_chart
    with ui.dialog().props('aria-label="Renombrar Organigrama"') as dlg, ui.card().classes(
        "w-[420px]"
    ):
        ui.label("Renombrar Organigrama").classes("text-base font-bold text-slate-800")
        name_in = (
            ui.input("Nombre del Organigrama", value=current.name)
            .props('aria-label="Nombre del Organigrama"')
            .classes("w-full")
        )

        def save_name() -> None:
            next_name = (name_in.value or "").strip()
            if not next_name:
                ui.notify("Ingresa un nombre válido.", type="negative")
                return
            try:
                service.rename_chart_entry(current.chartId, next_name)
            except DomainError as exc:
                ui.notify(str(exc), type="negative")
                return
            dlg.close()
            on_refresh()
            ui.notify("Organigrama renombrado")

        with ui.row().classes("w-full justify-end gap-2 mt-2"):
            ui.button("Cancelar", color="blue-grey-7", on_click=dlg.close).props("outline")
            ui.button("Guardar Nombre", color="light-blue-8", on_click=save_name)
    dlg.open()


def _duplicate_company_action(
    service: OrgChartWorkspaceService,
    target_id: str,
    on_refresh: Callable[[], None],
) -> bool:
    """Duplica una empresa y notifica el resultado."""
    if not _run_refresh(lambda: service.duplicate_company_profile(target_id), on_refresh):
        return False
    ui.notify("Empresa duplicada")
    return True


def _open_new_chart_dialog(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    options = {"": "Estructura base (vacía)"}
    options.update({template.templateId: template.name for template in list_templates()})
    with ui.dialog().props('aria-label="Nuevo organigrama"') as dlg, ui.card().classes(
        "w-[460px] max-w-full"
    ):
        ui.label("Nuevo organigrama").classes("text-base font-bold text-slate-800")
        template_in = (
            ui.select(options=options, value="", label="Plantilla")
            .props('aria-label="Plantilla"')
            .classes("w-full")
        )
        name_in = (
            ui.input("Nombre del organigrama", placeholder="Opcional")
            .props('aria-label="Nombre del organigrama"')
            .classes("w-full")
        )

        def create_chart_item() -> None:
            template_id = str(template_in.value or "")
            name = (name_in.value or "").strip() or None
            try:
                if template_id:
                    service.create_chart_from_template_entry(template_id, name)
                else:
                    fallback = f"Organigrama {len(service.active_company.charts) + 1}"
                    service.create_chart_entry(name or fallback)
            except DomainError as exc:
                ui.notify(str(exc), type="negative")
                return
            dlg.close()
            on_refresh()
            ui.notify("Organigrama creado")

        with ui.row().classes("w-full justify-end gap-2 mt-2"):
            ui.button("Cancelar", color="blue-grey-7", on_click=dlg.close).props("outline")
            ui.button("Crear organigrama", color="light-blue-8", on_click=create_chart_item)
    dlg.open()


def _open_company_dialog(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    with ui.dialog().props('aria-label="Gestión Multi-Empresa"') as dlg, ui.card().classes(
        "w-[520px] max-h-[85vh] overflow-auto"
    ):
        ui.label("Gestión Multi-Empresa").classes("text-base font-bold text-slate-800")
        name_in = (
            ui.input("Razón Social", placeholder="Constructora Austral S.A.")
            .props('aria-label="Razón Social"')
            .classes("w-full")
        )
        tax_in = ui.input("ID Fiscal / RUT").props('aria-label="ID Fiscal / RUT"').classes("w-full")
        with ui.row().classes("w-full gap-2"):
            p_col = ui.color_input("Color Estándar", value="#bce3fa")
            h_col = ui.color_input("Color Destacado", value="#60a5fa")
            s_col = ui.color_input("Color Operativo", value="#d9e6fc")

        def do_create() -> None:
            try:
                service.create_company_profile(
                    name=name_in.value or "Nueva Empresa",
                    tax_id=tax_in.value or "",
                    theme=CompanyTheme(
                        primaryColor=p_col.value or "#bce3fa",
                        highlightColor=h_col.value or "#60a5fa",
                        softColor=s_col.value or "#d9e6fc",
                    ),
                )
            except DomainError as exc:
                ui.notify(str(exc), type="negative")
                return
            dlg.close()
            on_refresh()
            ui.notify("Empresa creada y activada")

        ui.button("+ Crear y Activar Empresa", color="light-blue-8", on_click=do_create).classes(
            "w-full mt-1"
        )

        ui.separator().classes("my-2")
        ui.label("Empresas Registradas").classes("text-xs font-bold uppercase text-slate-600")
        for comp in service.workspace.companies:
            is_active = comp.companyId == service.active_company.companyId
            with ui.row().classes("w-full items-center justify-between border rounded p-2"):
                with ui.column().classes("gap-0"):
                    ui.label(f"{comp.name}{' (Activa)' if is_active else ''}").classes(
                        "text-xs font-bold text-slate-800"
                    )
                    ui.label(f"{len(comp.charts)} organigrama(s)").classes(
                        "text-[11px] text-slate-500"
                    )
                with ui.row().classes("gap-1"):
                    if not is_active:
                        cid = comp.companyId

                        def activate_company(target_id: str = cid) -> None:
                            if _run_refresh(lambda: service.select_company(target_id), on_refresh):
                                dlg.close()

                        ui.button("Activar", color="light-blue-8", on_click=activate_company).props(
                            "dense outline"
                        )
                    cid_dup = comp.companyId

                    def duplicate_company(target_id: str = cid_dup) -> None:
                        if _duplicate_company_action(service, target_id, on_refresh):
                            dlg.close()

                    ui.button("Duplicar", color="secondary", on_click=duplicate_company).props(
                        "dense outline"
                    )
                    if len(service.workspace.companies) > 1:
                        cid_del = comp.companyId

                        def remove_company(target_id: str = cid_del) -> None:
                            if _run_refresh(
                                lambda: service.delete_company_profile(target_id), on_refresh
                            ):
                                dlg.close()

                        ui.button("Eliminar", color="negative", on_click=remove_company).props(
                            "dense outline"
                        )

        with ui.row().classes("w-full justify-end mt-2"):
            ui.button("Cerrar", color="blue-grey-7", on_click=dlg.close).props("outline")
    dlg.open()


def _open_meta_dialog(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    meta = service.active_chart.docMeta
    draft_versions: list[dict[str, str]] = [v.model_dump() for v in meta.versions]

    with ui.dialog().props('aria-label="Datos del Documento SGC"') as dlg, ui.card().classes(
        "w-[660px] max-h-[85vh] overflow-auto"
    ):
        ui.label("Datos del Documento SGC").classes("text-base font-bold text-slate-800")
        with ui.grid(columns=3).classes("w-full gap-2"):
            logo_in = ui.input("Logo Texto", value=meta.logo)
            ver_in = ui.input("Versión", value=meta.version)
            date_in = ui.input("Fecha", value=meta.date)
            elab_in = ui.input("Elaborado por", value=meta.preparedBy)
            celab_in = ui.input("Cargo Elab.", value=meta.preparedRole)
            ui.label("")
            rev_in = ui.input("Revisado por", value=meta.reviewedBy)
            crev_in = ui.input("Cargo Rev.", value=meta.reviewedRole)
            ui.label("")
            apr_in = ui.input("Aprobado por", value=meta.approvedBy)
            capr_in = ui.input("Cargo Apr.", value=meta.approvedRole)

        ui.separator().classes("my-2")
        with ui.row().classes("w-full items-center justify-between"):
            ui.label("Historial de Cambios").classes("text-xs font-bold uppercase text-slate-600")
            ui.button(
                "+ Agregar Registro",
                color="light-blue-8",
                on_click=lambda: _add_version_draft(
                    draft_versions, ver_in, date_in, elab_in.value or "SGC", versions_box.refresh
                ),
            ).props("dense")

        @ui.refreshable
        def versions_box() -> None:
            with ui.column().classes("w-full gap-1.5"):
                for idx, item in enumerate(draft_versions):
                    with ui.row().classes("w-full items-center gap-1"):
                        ui.input(
                            value=item["ver"],
                            on_change=lambda e, i=idx: draft_versions[i].update(
                                {"ver": str(e.value or "")}
                            ),
                        ).props('dense aria-label="Versión"').classes("w-16")
                        ui.input(
                            value=item["desc"],
                            on_change=lambda e, i=idx: draft_versions[i].update(
                                {"desc": str(e.value or "")}
                            ),
                        ).props('dense aria-label="Cambios realizados"').classes("flex-1")
                        ui.input(
                            value=item["resp"],
                            on_change=lambda e, i=idx: draft_versions[i].update(
                                {"resp": str(e.value or "")}
                            ),
                        ).props('dense aria-label="Responsable"').classes("w-28")
                        ui.input(
                            value=item["date"],
                            on_change=lambda e, i=idx: draft_versions[i].update(
                                {"date": str(e.value or "")}
                            ),
                        ).props('dense aria-label="Fecha"').classes("w-24")

        versions_box()

        def save_meta() -> None:
            versions_tuple = tuple(VersionEntry(**v) for v in draft_versions) or (
                VersionEntry(ver="01", desc="Creación"),
            )
            updated = DocumentMeta(
                logo=logo_in.value or "Mi Empresa",
                logoImage=meta.logoImage,
                version=ver_in.value or "01",
                date=date_in.value or "",
                preparedBy=elab_in.value or "",
                preparedRole=celab_in.value or "",
                reviewedBy=rev_in.value or "",
                reviewedRole=crev_in.value or "",
                approvedBy=apr_in.value or "",
                approvedRole=capr_in.value or "",
                versions=versions_tuple,
            )
            try:
                service.update_meta(updated)
            except DomainError as exc:
                ui.notify(str(exc), type="negative")
                return
            dlg.close()
            on_refresh()
            ui.notify("Datos SGC actualizados")

        with ui.row().classes("w-full justify-end gap-2 mt-3"):
            ui.button("Cancelar", color="blue-grey-7", on_click=dlg.close).props("outline")
            ui.button("Guardar", color="light-blue-8", on_click=save_meta)
    dlg.open()


def _add_version_draft(
    draft_versions: list[dict[str, str]],
    ver_in: ui.input,
    date_in: ui.input,
    resp: str,
    refresh_box: Callable[[], None],
) -> None:
    next_ver = str(len(draft_versions) + 1).zfill(2)
    today_str = date.today().strftime("%d-%m-%Y")
    draft_versions.append(
        {
            "ver": next_ver,
            "desc": "Actualización de estructura organizacional",
            "resp": resp,
            "date": today_str,
        }
    )
    ver_in.value = next_ver
    date_in.value = today_str
    refresh_box()
