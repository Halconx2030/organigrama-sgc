"""Paginación determinista A4 horizontal por subárboles de primer nivel."""

from __future__ import annotations

from dataclasses import dataclass

from sgc_orgchart.domain.models import OrgNode

from .constants import H_GAP
from .metrics import SubtreeMetrics, compute_subtree_metrics


@dataclass(frozen=True)
class PageCapacity:
    """Capacidad geométrica máxima de una página A4 en unidades lógicas."""

    max_width: float = 1600.0
    max_height: float = 900.0


DEFAULT_PAGE_CAPACITY = PageCapacity()


@dataclass(frozen=True)
class PageSlice:
    """Página numerada con los nodos raíz que se dibujan en ella."""

    page_number: int
    roots: tuple[OrgNode, ...]


def _fits(metrics: SubtreeMetrics, capacity: PageCapacity) -> bool:
    return (
        metrics.subtree_width <= capacity.max_width
        and metrics.vertical_span <= capacity.max_height
    )


def _split_node(node: OrgNode, capacity: PageCapacity) -> list[OrgNode]:
    metrics = compute_subtree_metrics(node)
    if _fits(metrics, capacity):
        return [node]

    line_children = tuple(child for child in node.children if child.type != "staff")
    if not line_children:
        return [node]

    staff_children = tuple(child for child in node.children if child.type == "staff")
    parent_copy = node.model_copy(update={"children": staff_children})
    chunks: list[OrgNode] = [parent_copy]
    for child in line_children:
        chunks.extend(_split_node(child, capacity))
    return chunks


def _combined_width(chunks: list[tuple[OrgNode, SubtreeMetrics]]) -> float:
    if not chunks:
        return 0.0
    total = sum(metrics.subtree_width for _, metrics in chunks)
    return total + H_GAP * 16.0 * (len(chunks) - 1)


def paginate_tree(
    tree: OrgNode,
    capacity: PageCapacity = DEFAULT_PAGE_CAPACITY,
) -> tuple[PageSlice, ...]:
    """Divide un árbol en páginas A4 deterministas conservando todos los nodos."""
    chunk_nodes = _split_node(tree, capacity)
    measured = [(chunk, compute_subtree_metrics(chunk)) for chunk in chunk_nodes]

    grouped: list[list[tuple[OrgNode, SubtreeMetrics]]] = []
    current: list[tuple[OrgNode, SubtreeMetrics]] = []

    for item in measured:
        if not current:
            current.append(item)
            continue
        candidate = [*current, item]
        exceeds_width = _combined_width(candidate) > capacity.max_width
        exceeds_height = max(metrics.vertical_span for _, metrics in candidate) > (
            capacity.max_height
        )
        if exceeds_width or exceeds_height:
            grouped.append(current)
            current = [item]
        else:
            current = candidate

    if current:
        grouped.append(current)

    return tuple(
        PageSlice(page_number=index, roots=tuple(node for node, _ in group))
        for index, group in enumerate(grouped, start=1)
    )
