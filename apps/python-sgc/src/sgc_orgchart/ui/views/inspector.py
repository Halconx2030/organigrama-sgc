"""Panel inspector de cargo/área y controles jerárquicos."""

from __future__ import annotations

from collections.abc import Callable

from nicegui import events, ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import (
    DomainError,
    NodeStyle,
    OrgNode,
    RelationType,
    ValidationError,
    find_node_and_parent,
)
from sgc_orgchart.infrastructure.json_io import export_chart_v1_json, export_workspace_json

from ..inspector_helpers import (
    collect_all_nodes,
    collect_eligible_parents,
    get_sibling_move_state,
)
from .actions import _run_refresh
from .dialogs import _open_confirm_dialog
from .uploads import _handle_upload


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
    ).props('data-inspector tabindex=-1 aria-label="Inspector de cargo"'):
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
        holder_in, positions_in, vacancies_in = _render_staffing_fields(node)

        def apply_node_edit() -> None:
            try:
                val_style: NodeStyle = style_in.value or "primary"
                next_holder = (holder_in.value or "").strip() or None
                next_positions = _parse_optional_int(positions_in.value, "La dotación")
                next_vacancies = _parse_optional_int(vacancies_in.value, "Las vacantes")
                service.update_selected_node(
                    title=title_in.value,
                    style=val_style,
                    holder=next_holder,
                    positions=next_positions,
                    vacancies=next_vacancies,
                )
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
        ).props('data-import-upload aria-label="Importar JSON / Excel"').classes("w-full")


def _render_staffing_fields(
    node: OrgNode,
) -> tuple[ui.input, ui.number, ui.number]:
    """Renderiza titular, dotación y vacantes con validación en vivo."""
    holder_in = (
        ui.input(label="Titular", value=node.holder or "")
        .props('maxlength=120 aria-label="Titular"')
        .classes("w-full")
    )
    positions_in = (
        ui.number(label="Dotación", value=node.positions, min=0, step=1)
        .props('aria-label="Dotación"')
        .classes("w-full")
    )
    vacancies_in = (
        ui.number(label="Vacantes", value=node.vacancies, min=0, step=1)
        .props('aria-label="Vacantes"')
        .classes("w-full")
    )
    staffing_error = ui.label("").props('id=staffingError role=alert').classes(
        "text-xs text-rose-700"
    )
    staffing_error.set_visibility(False)

    def validate_staffing() -> None:
        try:
            next_positions = _parse_optional_int(positions_in.value, "La dotación")
            next_vacancies = _parse_optional_int(vacancies_in.value, "Las vacantes")
            if next_vacancies is not None and next_positions is None:
                raise ValidationError("Las vacantes requieren una dotación definida.")
            if (
                next_vacancies is not None
                and next_positions is not None
                and next_vacancies > next_positions
            ):
                raise ValidationError("Las vacantes no pueden superar la dotación.")
        except DomainError as exc:
            staffing_error.text = str(exc)
            staffing_error.set_visibility(True)
            return
        staffing_error.text = ""
        staffing_error.set_visibility(False)

    positions_in.on_value_change(lambda _: validate_staffing())
    vacancies_in.on_value_change(lambda _: validate_staffing())
    return holder_in, positions_in, vacancies_in


def _parse_optional_int(raw: object, label: str) -> int | None:
    """Convierte el valor de un input numérico opcional a entero no negativo."""
    if raw is None or raw == "":
        return None
    if isinstance(raw, bool) or not isinstance(raw, int | float | str):
        raise ValidationError(f"{label} debe ser un entero mayor o igual a 0.")
    try:
        numeric = float(raw)
    except ValueError as exc:
        raise ValidationError(f"{label} debe ser un entero mayor o igual a 0.") from exc
    if not numeric.is_integer() or numeric < 0:
        raise ValidationError(f"{label} debe ser un entero mayor o igual a 0.")
    return int(numeric)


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


def _on_svg_toggle_collapse(
    e: events.GenericEventArguments,
    on_toggle: Callable[[str], None],
) -> None:
    node_id = e.args if isinstance(e.args, str) else ""
    if node_id:
        on_toggle(node_id)
