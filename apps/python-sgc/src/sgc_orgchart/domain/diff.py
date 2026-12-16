"""Comparador estructural puro de dos árboles organizacionales."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict

from .models import OrgNode

DIFF_FIELDS = ("title", "style", "type", "holder", "positions", "vacancies")


class DiffNode(BaseModel):
    """Nodo plano añadido o eliminado respecto de otro árbol."""

    model_config = ConfigDict(frozen=True)

    id: str
    title: str
    parentId: str | None = None


class MovedNode(BaseModel):
    """Nodo existente cuyo superior directo cambió."""

    model_config = ConfigDict(frozen=True)

    id: str
    fromParent: str | None = None
    toParent: str | None = None


class UpdatedNode(BaseModel):
    """Nodo existente con campos propios modificados."""

    model_config = ConfigDict(frozen=True)

    id: str
    fields: tuple[str, ...]


class TreeDiff(BaseModel):
    """Resultado estructural determinista listo para API y UI."""

    model_config = ConfigDict(frozen=True)

    added: tuple[DiffNode, ...] = ()
    removed: tuple[DiffNode, ...] = ()
    moved: tuple[MovedNode, ...] = ()
    updated: tuple[UpdatedNode, ...] = ()


def _flatten(tree: OrgNode, parent_id: str | None) -> list[tuple[OrgNode, str | None]]:
    flat: list[tuple[OrgNode, str | None]] = [(tree, parent_id)]
    for child in tree.children:
        flat.extend(_flatten(child, tree.id))
    return flat


def _node_field(node: OrgNode, field: str) -> object:
    value = getattr(node, field)
    return value if value is not None else None


def diff_trees(before: OrgNode, after: OrgNode) -> TreeDiff:
    """Compara dos árboles por ID y devuelve altas, bajas, movimientos y cambios."""
    before_flat = _flatten(before, None)
    after_flat = _flatten(after, None)
    before_index = {node.id: (node, parent_id) for node, parent_id in before_flat}
    after_index = {node.id: (node, parent_id) for node, parent_id in after_flat}

    added = tuple(
        DiffNode(id=node.id, title=node.title, parentId=parent_id)
        for node, parent_id in after_flat
        if node.id not in before_index
    )
    removed = tuple(
        DiffNode(id=node.id, title=node.title, parentId=parent_id)
        for node, parent_id in before_flat
        if node.id not in after_index
    )

    moved: list[MovedNode] = []
    updated: list[UpdatedNode] = []
    for node, parent_id in after_flat:
        previous = before_index.get(node.id)
        if previous is None:
            continue
        old_node, old_parent_id = previous
        if old_parent_id != parent_id:
            moved.append(MovedNode(id=node.id, fromParent=old_parent_id, toParent=parent_id))
        changed_fields = tuple(
            field
            for field in DIFF_FIELDS
            if _node_field(old_node, field) != _node_field(node, field)
        )
        if changed_fields:
            updated.append(UpdatedNode(id=node.id, fields=changed_fields))

    return TreeDiff(added=added, removed=removed, moved=tuple(moved), updated=tuple(updated))
