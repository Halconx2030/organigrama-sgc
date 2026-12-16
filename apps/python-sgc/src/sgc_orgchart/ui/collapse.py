"""Estado de vista para colapsar y expandir ramas sin modificar el organigrama."""

from __future__ import annotations

from collections.abc import Callable
from collections.abc import Set as AbstractSet

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import OrgNode, find_node_and_parent, is_descendant

COLLAPSE_SHORTCUT_SCRIPT = """
<script>
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if ((event.key || '').toLowerCase() !== 'c') return;
  const target = event.target;
  if (target && (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
  const selected = document.querySelector('#orgSvg .node-group.node-selected');
  if (selected) {
    event.preventDefault();
    selected.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  }
});
</script>
"""


def collect_collapsible_ids(tree: OrgNode) -> frozenset[str]:
    """Devuelve todos los nodos con hijos que pueden colapsarse."""
    ids: set[str] = set()

    def visit(node: OrgNode) -> None:
        if node.children:
            ids.add(node.id)
        for child in node.children:
            visit(child)

    visit(tree)
    return frozenset(ids)


def expand_ancestors(
    collapsed_ids: AbstractSet[str],
    tree: OrgNode,
    selected_node_id: str,
) -> frozenset[str]:
    """Expande los ancestros colapsados del nodo seleccionado para mantenerlo visible."""
    if not collapsed_ids:
        return frozenset(collapsed_ids)
    next_ids = set(collapsed_ids)

    def visit(node: OrgNode, ancestors: tuple[str, ...]) -> bool:
        if node.id == selected_node_id:
            next_ids.difference_update(ancestors)
            return True
        for child in node.children:
            if visit(child, (*ancestors, node.id)):
                return True
        return False

    visit(tree, ())
    return frozenset(next_ids)


def toggle_branch(
    collapsed_ids: AbstractSet[str],
    tree: OrgNode,
    node_id: str,
    selected_node_id: str,
) -> tuple[frozenset[str], str, str]:
    """Alterna el colapso de una rama y conserva la selección visible."""
    found = find_node_and_parent(node_id, tree)
    if found is None:
        return frozenset(collapsed_ids), selected_node_id, "Cargo no encontrado."
    node = found.node
    if not node.children:
        return (
            frozenset(collapsed_ids),
            selected_node_id,
            "Este cargo no tiene ramas para colapsar.",
        )
    next_ids = set(collapsed_ids)
    if node_id in next_ids:
        next_ids.discard(node_id)
        return frozenset(next_ids), selected_node_id, "Rama expandida"
    next_ids.add(node_id)
    if selected_node_id != node_id and is_descendant(node, selected_node_id):
        selected_node_id = node_id
    return frozenset(next_ids), selected_node_id, "Rama colapsada"


def collapse_all_branches(
    tree: OrgNode,
    selected_node_id: str,
) -> tuple[frozenset[str], str, str]:
    """Colapsa todas las ramas y mueve la selección a la raíz visible."""
    ids = collect_collapsible_ids(tree)
    if not ids:
        return frozenset(), selected_node_id, "No hay ramas para colapsar."
    next_selected = tree.id if selected_node_id != tree.id else selected_node_id
    return ids, next_selected, "Ramas colapsadas"


def expand_all_branches(selected_node_id: str) -> tuple[frozenset[str], str, str]:
    """Expande todas las ramas conservando la selección."""
    return frozenset(), selected_node_id, "Ramas expandidas"


def apply_collapse_result(
    service: OrgChartWorkspaceService,
    collapsed_state: dict[str, frozenset[str]],
    result: tuple[frozenset[str], str, str],
    on_refresh: Callable[[], None],
    notify: Callable[[str], None],
) -> None:
    """Aplica el resultado de una acción de colapso al estado de la página."""
    next_ids, next_selected, message = result
    collapsed_state["ids"] = next_ids
    if next_selected != service.selected_node_id:
        service.select_node(next_selected)
    notify(message)
    on_refresh()


CollapseCallbacks = tuple[
    Callable[[str], None],
    Callable[[], None],
    Callable[[], None],
    Callable[[], None],
]


def build_collapse_callbacks(
    service: OrgChartWorkspaceService,
    collapsed_state: dict[str, frozenset[str]],
    on_refresh: Callable[[], None],
    notify: Callable[[str], None],
) -> CollapseCallbacks:
    """Construye las acciones de colapso asociadas al estado de una página."""

    def toggle_node(node_id: str) -> None:
        apply_collapse_result(
            service,
            collapsed_state,
            toggle_branch(
                collapsed_state["ids"],
                service.active_chart.orgTree,
                node_id,
                service.selected_node_id,
            ),
            on_refresh,
            notify,
        )

    def toggle_selected() -> None:
        toggle_node(service.selected_node_id)

    def collapse_all() -> None:
        apply_collapse_result(
            service,
            collapsed_state,
            collapse_all_branches(service.active_chart.orgTree, service.selected_node_id),
            on_refresh,
            notify,
        )

    def expand_all() -> None:
        apply_collapse_result(
            service,
            collapsed_state,
            expand_all_branches(service.selected_node_id),
            on_refresh,
            notify,
        )

    return toggle_node, toggle_selected, collapse_all, expand_all
