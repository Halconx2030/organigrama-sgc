"""Clonado profundo de árboles organizacionales con identificadores nuevos."""

from __future__ import annotations

from collections.abc import Callable
from uuid import uuid4

from .models import OrgNode


def _default_node_id() -> str:
    return f"node-{uuid4().hex[:10]}"


def clone_tree_with_new_ids(
    tree: OrgNode,
    make_id: Callable[[], str] | None = None,
) -> OrgNode:
    """Copia el árbol preservando campos y asignando un ID único a cada nodo."""
    generator = make_id or _default_node_id
    seen: set[str] = set()

    def next_id() -> str:
        candidate = generator()
        while candidate in seen:
            candidate = generator()
        seen.add(candidate)
        return candidate

    def clone(node: OrgNode) -> OrgNode:
        return node.model_copy(
            update={
                "id": next_id(),
                "children": tuple(clone(child) for child in node.children),
            }
        )

    return clone(tree)
