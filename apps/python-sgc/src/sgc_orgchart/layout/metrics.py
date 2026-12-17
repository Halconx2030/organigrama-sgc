"""Motor geométrico asimétrico puro para posicionamiento sin solapamientos."""

from __future__ import annotations

from collections.abc import Set as AbstractSet
from dataclasses import dataclass

from sgc_orgchart.domain.models import NodePosition, NodeStyle, OrgNode, RelationType

from .constants import (
    BOX_H,
    BOX_W,
    BUS_OFFSET,
    H_GAP,
    MIN_VIEWBOX_H,
    MIN_VIEWBOX_W,
    STAFF_BOTTOM_MARGIN,
    STAFF_GAP,
    STAFF_H,
    STAFF_TOP_OFFSET,
    STAFF_V_STEP,
    STAFF_W,
    START_LEFT_X,
    START_TOP_Y,
    V_GAP,
)


@dataclass(frozen=True)
class SubtreeMetrics:
    """Métricas asimétricas de ancho y alto para un subárbol."""

    source: OrgNode
    left_extent: float
    right_extent: float
    subtree_width: float
    parent_rel_x: float
    vertical_span: float
    line_children: tuple[SubtreeMetrics, ...]
    staff_children: tuple[OrgNode, ...]
    collapsed: bool = False
    hidden_descendants: int = 0


@dataclass(frozen=True)
class PositionedNode:
    """Nodo con coordenadas absolutas y dimensiones asignadas."""

    id: str
    title: str
    style: NodeStyle
    type: RelationType
    x: float
    y: float
    width: float
    height: float
    line_children: tuple[PositionedNode, ...]
    staff_children: tuple[PositionedNode, ...]
    holder: str | None = None
    positions: int | None = None
    vacancies: int | None = None
    collapsed: bool = False
    hidden_descendants: int = 0
    position: NodePosition | None = None


@dataclass(frozen=True)
class ViewBox:
    """Rectángulo de encuadre SVG."""

    x: float
    y: float
    width: float
    height: float


@dataclass(frozen=True)
class LayoutResult:
    """Resultado completo del cálculo de layout."""

    root: PositionedNode
    view_box: ViewBox


def count_descendants(node: OrgNode) -> int:
    """Cuenta todos los descendientes (línea y staff) de un nodo."""
    return sum(1 + count_descendants(child) for child in node.children)


def compute_subtree_metrics(
    node: OrgNode,
    collapsed_ids: AbstractSet[str] = frozenset(),
) -> SubtreeMetrics:
    """Calcula extensiones asimétricas y altura segura para evitar solapamientos."""
    is_collapsed = node.id in collapsed_ids and bool(node.children)
    if is_collapsed:
        line_raw: tuple[OrgNode, ...] = ()
        staff_children: tuple[OrgNode, ...] = ()
    else:
        line_raw = tuple(c for c in node.children if c.type != "staff")
        staff_children = tuple(c for c in node.children if c.type == "staff")
    line_children = tuple(compute_subtree_metrics(c, collapsed_ids) for c in line_raw)

    has_staff = len(staff_children) > 0
    self_left = BOX_W / 2.0
    self_right = max(BOX_W / 2.0, STAFF_GAP + STAFF_W) if has_staff else BOX_W / 2.0

    left_extent = self_left
    right_extent = self_right
    subtree_width = self_left + self_right
    parent_rel_x = 0.0

    if line_children:
        children_block_w = (
            sum(c.subtree_width for c in line_children) + (len(line_children) - 1) * H_GAP
        )
        first_rel_x = line_children[0].left_extent
        last_rel_x = children_block_w - line_children[-1].right_extent
        parent_rel_x = (first_rel_x + last_rel_x) / 2.0
        left_extent = max(self_left, parent_rel_x)
        right_extent = max(self_right, children_block_w - parent_rel_x)
        subtree_width = left_extent + right_extent

    staff_zone_height = (
        STAFF_TOP_OFFSET
        + (len(staff_children) - 1) * STAFF_V_STEP
        + STAFF_H
        + STAFF_BOTTOM_MARGIN
        + BUS_OFFSET
        if has_staff
        else 0.0
    )
    vertical_span = BOX_H + max(V_GAP, staff_zone_height)

    return SubtreeMetrics(
        source=node,
        left_extent=left_extent,
        right_extent=right_extent,
        subtree_width=subtree_width,
        parent_rel_x=parent_rel_x,
        vertical_span=vertical_span,
        line_children=line_children,
        staff_children=staff_children,
        collapsed=is_collapsed,
        hidden_descendants=count_descendants(node) if is_collapsed else 0,
    )


def assign_coordinates(
    metrics: SubtreeMetrics,
    left_x: float = START_LEFT_X,
    top_y: float = START_TOP_Y,
) -> PositionedNode:
    """Asigna coordenadas exactas centrando cada padre respecto a sus hijos de línea."""
    auto_x = left_x + metrics.left_extent
    auto_y = top_y
    source_position = metrics.source.position
    x = source_position.x if source_position is not None else auto_x
    y = source_position.y if source_position is not None else auto_y

    cursor_x = auto_x - metrics.parent_rel_x
    next_top_y = auto_y + metrics.vertical_span
    positioned_line: list[PositionedNode] = []
    for child in metrics.line_children:
        positioned_line.append(assign_coordinates(child, cursor_x, next_top_y))
        cursor_x += child.subtree_width + H_GAP

    positioned_staff = tuple(
        PositionedNode(
            id=staff.id,
            title=staff.title,
            style=staff.style,
            type=staff.type,
            x=(
                staff.position.x
                if staff.position is not None
                else auto_x + STAFF_GAP + STAFF_W / 2.0
            ),
            y=(
                staff.position.y
                if staff.position is not None
                else auto_y + BOX_H + STAFF_TOP_OFFSET + idx * STAFF_V_STEP
            ),
            width=STAFF_W,
            height=STAFF_H,
            line_children=(),
            staff_children=(),
            holder=staff.holder,
            positions=staff.positions,
            vacancies=staff.vacancies,
            position=staff.position,
        )
        for idx, staff in enumerate(metrics.staff_children)
    )

    return PositionedNode(
        id=metrics.source.id,
        title=metrics.source.title,
        style=metrics.source.style,
        type=metrics.source.type,
        x=x,
        y=y,
        width=BOX_W,
        height=BOX_H,
        line_children=tuple(positioned_line),
        staff_children=positioned_staff,
        holder=metrics.source.holder,
        positions=metrics.source.positions,
        vacancies=metrics.source.vacancies,
        collapsed=metrics.collapsed,
        hidden_descendants=metrics.hidden_descendants,
        position=source_position,
    )


def _scan_bounds(node: PositionedNode, bounds: list[float]) -> None:
    bounds[0] = min(bounds[0], node.x - BOX_W / 2.0 - 10.0)
    bounds[1] = max(bounds[1], node.x + BOX_W / 2.0 + 10.0)
    bounds[2] = min(bounds[2], node.y - 14.0)
    bounds[3] = max(bounds[3], node.y + BOX_H + 14.0)

    for st in node.staff_children:
        bounds[0] = min(bounds[0], st.x - STAFF_W / 2.0 - 10.0)
        bounds[1] = max(bounds[1], st.x + STAFF_W / 2.0 + 10.0)
        bounds[2] = min(bounds[2], st.y - 14.0)
        bounds[3] = max(bounds[3], st.y + STAFF_H + 14.0)

    for child in node.line_children:
        _scan_bounds(child, bounds)


def compute_layout(
    org_tree: OrgNode,
    collapsed_ids: AbstractSet[str] = frozenset(),
) -> LayoutResult:
    """Calcula el layout completo y el viewBox ajustado sin recortes."""
    metrics = compute_subtree_metrics(org_tree, collapsed_ids)
    root = assign_coordinates(metrics, START_LEFT_X, START_TOP_Y)
    bounds = [float("inf"), float("-inf"), float("inf"), float("-inf")]
    _scan_bounds(root, bounds)
    min_x, max_x, min_y, max_y = bounds
    vb_y = min(0.0, min_y - 10.0)

    return LayoutResult(
        root=root,
        view_box=ViewBox(
            x=min_x - 10.0,
            y=vb_y,
            width=max(MIN_VIEWBOX_W, max_x - min_x + 20.0),
            height=max(MIN_VIEWBOX_H, max_y + 10.0 - vb_y),
        ),
    )
