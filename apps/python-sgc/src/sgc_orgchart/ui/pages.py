"""Interfaz gráfica NiceGUI 100% offline para el Editor de Organigrama SGC."""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import date
from pathlib import Path

from nicegui import events, ui

from sgc_orgchart.application.services import (
    OrgChartWorkspaceService,
    WorkspaceServiceContext,
)
from sgc_orgchart.domain import (
    CompanyTheme,
    DocumentMeta,
    DomainError,
    MultiCompanyWorkspace,
    NodeStyle,
    OrgNode,
    RelationType,
    VersionEntry,
    find_node_and_parent,
)
from sgc_orgchart.exporters import (
    export_to_excel,
    export_to_pdf,
    export_to_png,
    export_to_svg,
    import_chart_from_excel,
)
from sgc_orgchart.infrastructure.json_io import (
    export_chart_v1_json,
    export_workspace_json,
    parse_imported_json,
)

from .a4_preview import build_a4_document_html
from .inspector_helpers import (
    collect_all_nodes,
    collect_eligible_parents,
    get_sibling_move_state,
)
from .theme import A4_CSS

logger = logging.getLogger(__name__)

MAX_JSON_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_EXCEL_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_UPLOAD_SUFFIXES = {".json", ".xlsx"}


def _run_refresh(action: Callable[[], object], on_refresh: Callable[[], None]) -> bool:
    """Ejecuta una acción de dominio y traduce cualquier error a feedback UI."""
    try:
        result = action()
    except DomainError as exc:
        ui.notify(str(exc), type="negative")
        return False
    except Exception:  # noqa: BLE001 - la UI debe sobrevivir a fallos inesperados
        logger.exception("Error inesperado ejecutando una acción del editor")
        ui.notify("Ocurrió un error inesperado. Revisa el registro local.", type="negative")
        return False
    if result is False:
        ui.notify("No hay cambios para aplicar.", type="info")
        return False
    on_refresh()
    return True


def _open_confirm_dialog(title: str, message: str, on_confirm: Callable[[], object]) -> None:
    with ui.dialog() as dlg, ui.card().classes("w-[400px]"):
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
    with ui.dialog() as dlg, ui.card().classes("w-[420px]"):
        ui.label("Renombrar Organigrama").classes("text-base font-bold text-slate-800")
        name_in = ui.input("Nombre del Organigrama", value=current.name).classes("w-full")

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


def _open_company_dialog(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    with ui.dialog() as dlg, ui.card().classes("w-[520px] max-h-[85vh] overflow-auto"):
        ui.label("Gestión Multi-Empresa").classes("text-base font-bold text-slate-800")
        name_in = ui.input("Razón Social", placeholder="Constructora Austral S.A.").classes(
            "w-full"
        )
        tax_in = ui.input("ID Fiscal / RUT").classes("w-full")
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

    with ui.dialog() as dlg, ui.card().classes("w-[660px] max-h-[85vh] overflow-auto"):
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
                        ).props("dense").classes("w-16")
                        ui.input(
                            value=item["desc"],
                            on_change=lambda e, i=idx: draft_versions[i].update(
                                {"desc": str(e.value or "")}
                            ),
                        ).props("dense").classes("flex-1")
                        ui.input(
                            value=item["resp"],
                            on_change=lambda e, i=idx: draft_versions[i].update(
                                {"resp": str(e.value or "")}
                            ),
                        ).props("dense").classes("w-28")
                        ui.input(
                            value=item["date"],
                            on_change=lambda e, i=idx: draft_versions[i].update(
                                {"date": str(e.value or "")}
                            ),
                        ).props("dense").classes("w-24")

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


async def _handle_upload(
    e: events.UploadEventArguments,
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    suffix = Path(e.file.name or "").suffix.lower()
    if suffix not in ALLOWED_UPLOAD_SUFFIXES:
        ui.notify("Solo se permiten archivos .json o .xlsx", type="negative")
        return
    max_bytes = MAX_EXCEL_UPLOAD_BYTES if suffix == ".xlsx" else MAX_JSON_UPLOAD_BYTES
    try:
        chunks: list[bytes] = []
        total = 0
        async for chunk in e.file.iterate(chunk_size=1024 * 1024):
            total += len(chunk)
            if total > max_bytes:
                ui.notify(
                    f"El archivo supera el límite de {max_bytes // (1024 * 1024)} MB.",
                    type="negative",
                )
                return
            chunks.append(chunk)
        raw = b"".join(chunks)
    except Exception:  # noqa: BLE001 - error de lectura del navegador
        logger.exception("No se pudo leer el archivo importado")
        ui.notify("No se pudo leer el archivo.", type="negative")
        return

    try:
        if suffix == ".xlsx":
            imported = import_chart_from_excel(raw)
            if imported is None:
                ui.notify("Excel inválido: falta hoja 'Cargos'", type="negative")
                return
            tree, meta = imported
            service.replace_active_chart(tree, meta)
            on_refresh()
            ui.notify("Organigrama importado desde Excel")
            return

        parsed = parse_imported_json(raw.decode("utf-8", errors="replace"))
        if parsed is None:
            ui.notify("Archivo JSON inválido", type="negative")
            return
        kind, data = parsed
        if kind == "workspace-v2" and isinstance(data, MultiCompanyWorkspace):
            service.replace_workspace(data)
        elif isinstance(data, tuple):
            tree, meta_opt = data
            service.replace_active_chart(tree, meta_opt)
        else:
            ui.notify("No se pudo interpretar el respaldo.", type="negative")
            return
        on_refresh()
        ui.notify("Respaldo importado correctamente")
    except DomainError as exc:
        ui.notify(str(exc), type="negative")
    except Exception:  # noqa: BLE001 - archivo corrupto o zip-bomb
        logger.exception("Error importando archivo")
        ui.notify("El archivo está corrupto o no es válido.", type="negative")


def _render_inspector_content(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    tree = service.active_chart.orgTree
    found = find_node_and_parent(service.selected_node_id, tree)
    if found is None:
        return
    node = found.node
    parent = found.parent
    is_root = parent is None
    is_staff = node.type == "staff"

    with ui.column().classes(
        "no-print w-80 h-full bg-white border-r p-4 overflow-y-auto shrink-0 gap-3"
    ):
        ui.label("INSPECTOR DE CARGO / ÁREA").classes("text-xs font-bold text-slate-500")
        node_opts = collect_all_nodes(tree)

        def on_select_node(e: events.ValueChangeEventArguments[object]) -> None:
            next_id = str(e.value)
            if next_id and next_id != service.selected_node_id:
                _run_refresh(lambda: service.select_node(next_id), on_refresh)

        ui.select(
            label="Seleccionar Cargo",
            options=node_opts,
            value=node.id if node.id in node_opts else tree.id,
            on_change=on_select_node,
        ).classes("w-full")

        title_in = ui.textarea(label="Nombre del Cargo / Área", value=node.title).classes("w-full")
        style_in = ui.select(
            label="Estilo de Tarjeta",
            options={"primary": "Estándar", "highlight": "Destacado", "soft": "Operativo"},
            value=node.style,
        ).classes("w-full")

        def apply_node_edit() -> None:
            try:
                val_style: NodeStyle = style_in.value or "primary"
                service.update_selected_node(title=title_in.value, style=val_style)
                on_refresh()
            except DomainError as exc:
                ui.notify(str(exc), type="negative")

        ui.button("Aplicar Cambios", color="light-blue-8", on_click=apply_node_edit).classes(
            "w-full"
        )

        if not is_root and parent is not None:
            _render_hierarchy_controls(service, tree, node.id, node.type, parent.id, on_refresh)

        if not is_staff:
            ui.button(
                "+ Nueva Área / Subordinado",
                color="green-7",
                on_click=lambda: _run_refresh(lambda: service.add_child("line"), on_refresh),
            ).classes("w-full")
            ui.button(
                "+ Cargo Staff Lateral",
                color="light-blue-8",
                on_click=lambda: _run_refresh(lambda: service.add_child("staff"), on_refresh),
            ).props("outline").classes("w-full")

        if not is_root:
            ui.button(
                "Eliminar Cargo y Rama",
                color="negative",
                on_click=lambda: _open_confirm_dialog(
                    "Eliminar cargo",
                    f'¿Seguro que deseas eliminar "{node.title}" y su rama dependiente?',
                    lambda: _run_refresh(service.delete_selected_node, on_refresh),
                ),
            ).props("outline").classes("w-full")

        ui.separator()
        with ui.row().classes("w-full gap-2"):
            ui.button(
                "Guardar JSON",
                color="blue-grey-8",
                on_click=lambda: ui.download(
                    export_chart_v1_json(tree, service.active_chart.docMeta).encode("utf-8"),
                    f"organigrama_v{service.active_chart.docMeta.version}.json",
                ),
            ).props("outline dense").classes("flex-1")
            ui.button(
                "Respaldo Multi",
                color="blue-grey-8",
                on_click=lambda: ui.download(
                    export_workspace_json(service.workspace).encode("utf-8"),
                    "sgc_workspace.sgc-workspace.json",
                ),
            ).props("outline dense").classes("flex-1")
        ui.upload(
            label="Importar JSON / Excel",
            on_upload=lambda e: _handle_upload(e, service, on_refresh),
            auto_upload=True,
        ).classes("w-full")


def _render_hierarchy_controls(
    service: OrgChartWorkspaceService,
    tree: OrgNode,
    node_id: str,
    node_type: RelationType,
    parent_id: str,
    on_refresh: Callable[[], None],
) -> None:
    def try_change_relation(next_rel: str) -> None:
        if next_rel == node_type:
            return
        try:
            rel: RelationType = "staff" if next_rel == "staff" else "line"
            service.update_selected_node(relation_type=rel)
            on_refresh()
        except DomainError as exc:
            ui.notify(str(exc), type="negative")

    ui.select(
        label="Relación Jerárquica",
        options={"line": "Subordinado Directo", "staff": "Staff Lateral"},
        value=node_type,
        on_change=lambda e: try_change_relation(str(e.value)),
    ).classes("w-full")

    can_prev, can_next = get_sibling_move_state(tree, node_id)
    with ui.row().classes("w-full gap-2"):
        b_prev = (
            ui.button(
                "← Izq/Subir",
                color="blue-grey-2",
                on_click=lambda: _run_refresh(
                    lambda: service.move_selected_sibling(-1), on_refresh
                ),
            )
            .props('text-color="dark"')
            .classes("flex-1")
        )
        b_next = (
            ui.button(
                "Der/Bajar →",
                color="blue-grey-2",
                on_click=lambda: _run_refresh(lambda: service.move_selected_sibling(1), on_refresh),
            )
            .props('text-color="dark"')
            .classes("flex-1")
        )
        if not can_prev:
            b_prev.disable()
        if not can_next:
            b_next.disable()

    found = find_node_and_parent(node_id, tree)
    if found is not None:
        eligible = collect_eligible_parents(tree, found.node)
        if eligible and parent_id in eligible:

            def on_change_parent(e: events.ValueChangeEventArguments[object]) -> None:
                next_parent = str(e.value)
                if next_parent and next_parent != parent_id:
                    _run_refresh(lambda: service.reparent(node_id, next_parent), on_refresh)

            ui.select(
                label="Reporta a (Superior)",
                options=eligible,
                value=parent_id,
                on_change=on_change_parent,
            ).classes("w-full")


def _on_svg_node_click(
    e: events.GenericEventArguments,
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    node_id = e.args if isinstance(e.args, str) else ""
    if node_id:
        _run_refresh(lambda: service.select_node(node_id), on_refresh)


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
