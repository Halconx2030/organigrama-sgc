"""Operaciones puras e inmutables sobre el árbol jerárquico del organigrama."""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass

from .exceptions import (
    CycleDetectedError,
    EntityNotFoundError,
    RootNodeError,
    StaffCannotHaveChildrenError,
    ValidationError,
)
from .models import NodeStyle, OrgNode, RelationType


@dataclass(frozen=True)
class NodeLookupResult:
    """Resultado de búsqueda de un nodo y su superior inmediato."""

    node: OrgNode
    parent: OrgNode | None


def find_node_and_parent(
    node_id: str,
    current: OrgNode,
    parent: OrgNode | None = None,
) -> NodeLookupResult | None:
    """Busca un nodo y su padre inmediato dentro del árbol."""
    if current.id == node_id:
        return NodeLookupResult(node=current, parent=parent)
    for child in current.children:
        found = find_node_and_parent(node_id, child, current)
        if found is not None:
            return found
    return None


def is_descendant(ancestor_node: OrgNode, target_id: str) -> bool:
    """Verifica si target_id es descendiente directo o indirecto de ancestor_node."""
    for child in ancestor_node.children:
        if child.id == target_id or is_descendant(child, target_id):
            return True
    return False


def _map_tree(node: OrgNode, mapper: Callable[[OrgNode], OrgNode]) -> OrgNode:
    updated_children = tuple(_map_tree(child, mapper) for child in node.children)
    return mapper(node.model_copy(update={"children": updated_children}))


def _remove_node_recursive(node: OrgNode, target_id: str) -> OrgNode:
    remaining = tuple(
        _remove_node_recursive(child, target_id) for child in node.children if child.id != target_id
    )
    return node.model_copy(update={"children": remaining})


def move_sibling(tree: OrgNode, node_id: str, direction: int) -> OrgNode:
    """Reordena un nodo entre hermanos del mismo tipo (line o staff)."""
    if direction not in (-1, 1):
        raise ValidationError("La dirección de reordenamiento debe ser -1 o 1.")

    found = find_node_and_parent(node_id, tree)
    if found is None or found.parent is None:
        raise RootNodeError("El nodo raíz no puede reordenarse.")

    siblings = list(found.parent.children)
    matching_indices = [idx for idx, ch in enumerate(siblings) if ch.type == found.node.type]
    current_sibling_index = next(idx for idx, ch in enumerate(siblings) if ch.id == node_id)
    current_pos = matching_indices.index(current_sibling_index)
    target_pos = current_pos + direction

    if target_pos < 0 or target_pos >= len(matching_indices):
        raise ValidationError("El cargo ya se encuentra en el extremo de su grupo.")

    from_idx = matching_indices[current_pos]
    to_idx = matching_indices[target_pos]
    siblings[from_idx], siblings[to_idx] = siblings[to_idx], siblings[from_idx]

    parent_id = found.parent.id
    return _map_tree(
        tree,
        lambda curr: (
            curr.model_copy(update={"children": tuple(siblings)}) if curr.id == parent_id else curr
        ),
    )


def reparent_node(tree: OrgNode, node_id: str, new_parent_id: str) -> OrgNode:
    """Reasigna un nodo a un nuevo superior directo validando ciclos y restricciones staff."""
    source = find_node_and_parent(node_id, tree)
    target = find_node_and_parent(new_parent_id, tree)
    if source is None or source.parent is None or target is None:
        raise EntityNotFoundError("Origen o destino inválido para reasignación.")
    if target.node.id == source.parent.id:
        raise ValidationError("El cargo ya depende de ese superior.")
    if target.node.type == "staff":
        raise StaffCannotHaveChildrenError("Un cargo Staff Lateral no puede tener subordinados.")
    if target.node.id == source.node.id or is_descendant(source.node, target.node.id):
        raise CycleDetectedError("No se puede mover un cargo dentro de su propia rama.")

    detached = _remove_node_recursive(tree, node_id)
    return _map_tree(
        detached,
        lambda curr: (
            curr.model_copy(update={"children": (*curr.children, source.node)})
            if curr.id == new_parent_id
            else curr
        ),
    )


def add_child_node(
    tree: OrgNode,
    parent_id: str,
    relation_type: RelationType,
    custom_id: str | None = None,
) -> tuple[OrgNode, str]:
    """Agrega un nuevo cargo dependiente bajo el nodo indicado y retorna (nuevo_arbol, nuevo_id)."""
    found = find_node_and_parent(parent_id, tree)
    if found is None:
        raise EntityNotFoundError("No se encontró el cargo superior.")
    if found.node.type == "staff":
        raise StaffCannotHaveChildrenError(
            "Selecciona un cargo de línea principal para agregar dependencias."
        )

    new_id = custom_id or f"node-{int(time.time() * 1000)}"
    new_node = OrgNode(
        id=new_id,
        title="ASISTENTE / ANALISTA" if relation_type == "staff" else "NUEVA ÁREA / CARGO",
        style="highlight",
        type=relation_type,
        children=(),
    )

    next_tree = _map_tree(
        tree,
        lambda curr: (
            curr.model_copy(update={"children": (*curr.children, new_node)})
            if curr.id == parent_id
            else curr
        ),
    )
    return next_tree, new_id


def delete_node(tree: OrgNode, node_id: str) -> tuple[OrgNode, str]:
    """Elimina un nodo no raíz y su rama, retornando (nuevo_arbol, parent_id)."""
    found = find_node_and_parent(node_id, tree)
    if found is None or found.parent is None:
        raise RootNodeError("No se puede eliminar la Gerencia General.")
    return _remove_node_recursive(tree, node_id), found.parent.id


def update_node(
    tree: OrgNode,
    node_id: str,
    title: str | None = None,
    style: NodeStyle | None = None,
    relation_type: RelationType | None = None,
) -> OrgNode:
    """Actualiza propiedades de un nodo respetando las reglas del dominio."""
    found = find_node_and_parent(node_id, tree)
    if found is None:
        raise EntityNotFoundError("Cargo no encontrado.")

    if relation_type == "staff":
        if found.parent is None:
            raise RootNodeError("El nodo raíz debe permanecer como línea principal.")
        if len(found.node.children) > 0:
            raise StaffCannotHaveChildrenError(
                "Un cargo Staff lateral no puede tener sub-áreas dependientes."
            )

    next_title = (title.strip() or "SIN NOMBRE") if title is not None else found.node.title
    next_style = style if style is not None else found.node.style
    next_type = relation_type if relation_type is not None else found.node.type

    return _map_tree(
        tree,
        lambda curr: (
            curr.model_copy(update={"title": next_title, "style": next_style, "type": next_type})
            if curr.id == node_id
            else curr
        ),
    )
