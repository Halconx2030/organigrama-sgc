"""Funciones puras de apoyo para el inspector lateral NiceGUI."""

from __future__ import annotations

from sgc_orgchart.domain import OrgNode, find_node_and_parent, is_descendant


def collect_all_nodes(tree: OrgNode) -> dict[str, str]:
    """Retorna un diccionario {node_id: etiqueta_indentada} con todos los cargos del árbol."""
    options: dict[str, str] = {}

    def _walk(node: OrgNode, depth: int) -> None:
        indent = "— " * min(depth, 4) if depth > 0 else ""
        suffix = " [Staff]" if node.type == "staff" else ""
        options[node.id] = f"{indent}{node.title}{suffix}"
        for child in node.children:
            _walk(child, depth + 1)

    _walk(tree, 0)
    return options


def collect_eligible_parents(tree: OrgNode, selected_node: OrgNode) -> dict[str, str]:
    """Retorna un diccionario {node_id: etiqueta_indentada} de superiores válidos."""
    options: dict[str, str] = {}

    def _walk(candidate: OrgNode, depth: int) -> None:
        if candidate.type == "staff":
            return
        if candidate.id == selected_node.id or is_descendant(selected_node, candidate.id):
            return
        indent = "— " * min(depth, 4) if depth > 0 else ""
        options[candidate.id] = f"{indent}{candidate.title}"
        for child in candidate.children:
            _walk(child, depth + 1)

    _walk(tree, 0)
    return options


def get_sibling_move_state(tree: OrgNode, node_id: str) -> tuple[bool, bool]:
    """Retorna (can_move_prev, can_move_next) entre hermanos del mismo tipo."""
    found = find_node_and_parent(node_id, tree)
    if found is None or found.parent is None:
        return False, False
    same_type = [ch.id for ch in found.parent.children if ch.type == found.node.type]
    if node_id not in same_type:
        return False, False
    idx = same_type.index(node_id)
    return idx > 0, idx < len(same_type) - 1
