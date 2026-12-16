"""Buscador de cargos sin acentos y navegación asistida en el SVG."""

from __future__ import annotations

import json
import logging
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass

from nicegui import events, ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain.models import OrgNode

logger = logging.getLogger(__name__)

SEARCH_SHORTCUT_SCRIPT = """
<script>
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key && event.key.toLowerCase() === 'f') {
    const host = document.getElementById('searchInput');
    const input = host && (host.matches('input') ? host : host.querySelector('input'));
    if (input) {
      event.preventDefault();
      input.focus();
      if (typeof input.select === 'function') input.select();
    }
  }
});
</script>
"""


def normalize_search_text(value: str) -> str:
    """Normaliza texto a minúsculas sin diacríticos para búsqueda tolerante."""
    decomposed = unicodedata.normalize("NFD", value)
    without_marks = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return without_marks.lower().strip()


@dataclass(frozen=True)
class SearchMatch:
    """Coincidencia de búsqueda con su ruta jerárquica desde la raíz."""

    node_id: str
    title: str
    path: tuple[str, ...]


def search_tree(tree: OrgNode, query: str) -> tuple[SearchMatch, ...]:
    """Busca coincidencias en preorden por título normalizado sin perder la ruta."""
    normalized_query = normalize_search_text(query)
    if not normalized_query:
        return ()

    matches: list[SearchMatch] = []

    def visit(node: OrgNode, parent_path: tuple[str, ...]) -> None:
        path = (*parent_path, node.title)
        if normalized_query in normalize_search_text(node.title):
            matches.append(SearchMatch(node_id=node.id, title=node.title, path=path))
        for child in node.children:
            visit(child, path)

    visit(tree, ())
    return tuple(matches)


def focus_search_input() -> None:
    """Enfoca el campo de búsqueda desde el menú Ver o el atajo Ctrl+F."""
    try:
        ui.run_javascript(
            "const host=document.getElementById('searchInput');"
            "const input=host&&(host.matches('input')?host:host.querySelector('input'));"
            "input?.focus?.();"
        )
    except Exception:  # noqa: BLE001 - sin navegador en simulación
        logger.debug("No se pudo enfocar el buscador")


def _scroll_and_focus_script(node_id: str) -> str:
    escaped_id = node_id.replace("\\", "\\\\").replace('"', '\\"')
    selector = json.dumps(f'[data-node-id="{escaped_id}"]')
    return (
        f"document.querySelector({selector})"
        "?.scrollIntoView?.({block:'center',inline:'center'});"
        "const inspector=document.querySelector('[data-inspector]');"
        "const focusable=inspector?.querySelector('textarea,input,select,button')??inspector;"
        "focusable?.focus?.();"
    )


def _scroll_and_focus_node(node_id: str) -> None:
    try:
        ui.run_javascript(_scroll_and_focus_script(node_id))
    except Exception:  # noqa: BLE001 - en simulación/pruebas puede no haber navegador
        logger.debug("No se pudo ejecutar el centrado JS del nodo %s", node_id)


def select_search_match(
    service: OrgChartWorkspaceService,
    match: SearchMatch,
    on_select: Callable[[], None],
) -> None:
    """Selecciona el nodo de la coincidencia, refresca la UI y centra el SVG."""
    service.select_node(match.node_id)
    on_select()
    _scroll_and_focus_node(match.node_id)


def render_search_box(
    service: OrgChartWorkspaceService,
    on_select: Callable[[], None],
) -> ui.input:
    """Renderiza el buscador con lista filtrada de coincidencias y ruta."""
    query_state = {"value": ""}

    with ui.column().classes("w-full gap-1 no-print"):
        search_input = (
            ui.input(
                label="Buscar cargo",
                placeholder="Ej: gestión, gerente… (Ctrl+F)",
                value="",
            )
            .props(
                'id=searchInput dense outlined clearable '
                'aria-label="Buscar cargo"'
            )
            .classes("w-full max-w-md")
        )

        @ui.refreshable
        def results_box() -> None:
            query = query_state["value"]
            if not normalize_search_text(query):
                return
            matches = search_tree(service.active_chart.orgTree, query)
            if not matches:
                ui.label("Sin coincidencias").props("role=status").classes(
                    "text-xs text-slate-600 px-1"
                )
                return
            with ui.column().classes(
                "w-full max-w-xl gap-1 max-h-40 overflow-auto bg-white rounded p-2 "
                "border border-slate-300"
            ).props("role=list aria-label=Resultados de búsqueda"):
                for match in matches:
                    path_text = " › ".join(match.path)
                    with ui.row().classes("w-full items-center gap-2 no-wrap"):
                        ui.button(
                            match.title,
                            on_click=lambda m=match: select_search_match(
                                service, m, on_select
                            ),
                        ).props(
                            'dense flat no-caps align=left '
                            f'aria-label="Ir al cargo {match.title}"'
                        ).classes("text-left")
                        ui.label(path_text).classes(
                            "text-[11px] text-slate-600 truncate"
                        )

        def on_search_change(e: events.ValueChangeEventArguments[str]) -> None:
            query_state["value"] = str(e.value or "")
            results_box.refresh()

        search_input.on_value_change(on_search_change)
        results_box()

    return search_input
