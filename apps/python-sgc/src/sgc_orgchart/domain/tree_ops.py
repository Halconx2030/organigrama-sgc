"""Operaciones puras e inmutables sobre el árbol jerárquico del organigrama."""

from __future__ import annotations

import math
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
from .models import NodePosition, NodeStyle, OrgNode, RelationType


class UnsetType:
    """Centinela para distinguir campos no enviados de campos limpiados."""


UNSET = UnsetType()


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
    clean_node = clear_positions(source.node)
    return _map_tree(
        detached,
        lambda curr: (
            curr.model_copy(update={"children": (*curr.children, clean_node)})
            if curr.id == new_parent_id
            else curr
        ),
    )


def clear_positions(node: OrgNode) -> OrgNode:
    """Quita las posiciones manuales de todo un subárbol para volver al auto-layout."""
    return _map_tree(
        node,
        lambda curr: (
            curr.model_copy(update={"position": None}) if curr.position is not None else curr
        ),
    )


def tree_has_manual_positions(node: OrgNode) -> bool:
    """Indica si algún nodo del árbol conserva una posición manual."""
    if node.position is not None:
        return True
    return any(tree_has_manual_positions(child) for child in node.children)


def _round_coordinate(value: float) -> float:
    rounded = round(value * 100.0) / 100.0
    return 0.0 if rounded == 0 else rounded


def set_node_position(tree: OrgNode, node_id: str, x: float, y: float) -> OrgNode:
    """Fija una posición manual (centro X y borde superior Y) para un nodo."""
    found = find_node_and_parent(node_id, tree)
    if found is None:
        raise EntityNotFoundError("Cargo no encontrado.")
    if (
        isinstance(x, bool)
        or isinstance(y, bool)
        or not isinstance(x, (int, float))
        or not isinstance(y, (int, float))
        or not math.isfinite(float(x))
        or not math.isfinite(float(y))
    ):
        raise ValidationError("La posición debe tener coordenadas numéricas finitas.")
    next_position = NodePosition(x=_round_coordinate(float(x)), y=_round_coordinate(float(y)))
    return _map_tree(
        tree,
        lambda curr: (
            curr.model_copy(update={"position": next_position}) if curr.id == node_id else curr
        ),
    )


def clear_all_positions(tree: OrgNode) -> OrgNode:
    """Elimina todas las posiciones manuales del árbol para restablecer el auto-layout."""
    return clear_positions(tree)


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
    holder: str | None | UnsetType = UNSET,
    positions: int | None | UnsetType = UNSET,
    vacancies: int | None | UnsetType = UNSET,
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
    next_holder, next_positions, next_vacancies = _resolve_staffing_update(
        found.node, holder, positions, vacancies
    )

    update_values: dict[str, object] = {
        "title": next_title,
        "style": next_style,
        "type": next_type,
        "holder": next_holder,
        "positions": next_positions,
        "vacancies": next_vacancies,
    }
    return _map_tree(
        tree,
        lambda curr: (
            curr.model_copy(update=update_values) if curr.id == node_id else curr
        ),
    )


def _resolve_staffing_update(
    current: OrgNode,
    holder: str | None | UnsetType,
    positions: int | None | UnsetType,
    vacancies: int | None | UnsetType,
) -> tuple[str | None, int | None, int | None]:
    """Resuelve y valida titular, dotación y vacantes contra los valores actuales."""
    if isinstance(holder, UnsetType):
        next_holder = current.holder
    elif holder is None:
        next_holder = None
    else:
        cleaned_holder = holder.strip()
        if len(cleaned_holder) > 120:
            raise ValidationError("El titular no puede superar 120 caracteres.")
        next_holder = cleaned_holder or None

    next_positions = _resolve_int_update(positions, current.positions, "La dotación")
    next_vacancies = _resolve_int_update(vacancies, current.vacancies, "Las vacantes")
    if next_vacancies is not None:
        if next_positions is None:
            raise ValidationError("Las vacantes requieren una dotación definida.")
        if next_vacancies > next_positions:
            raise ValidationError("Las vacantes no pueden superar la dotación.")
    return next_holder, next_positions, next_vacancies


def _resolve_int_update(
    incoming: int | None | UnsetType,
    current: int | None,
    field_label: str,
) -> int | None:
    """Preserva, limpia o valida un entero no negativo de dotación/vacantes."""
    if isinstance(incoming, UnsetType):
        return current
    if incoming is None:
        return None
    if isinstance(incoming, bool) or incoming < 0:
        raise ValidationError(f"{field_label} debe ser un entero mayor o igual a 0.")
    return incoming
