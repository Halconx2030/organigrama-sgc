"""Capa de layout SVG puro sin dependencias de interfaz."""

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
from .metrics import (
    LayoutResult,
    PositionedNode,
    SubtreeMetrics,
    ViewBox,
    assign_coordinates,
    compute_layout,
    compute_subtree_metrics,
)
from .pagination import (
    DEFAULT_PAGE_CAPACITY,
    PageCapacity,
    PageSlice,
    paginate_tree,
)
from .svg_builder import build_org_chart_svg, escape_xml
from .text_fit import compute_adaptive_font_size, wrap_text_lines

__all__ = [
    "BOX_H",
    "BOX_W",
    "BUS_OFFSET",
    "DEFAULT_PAGE_CAPACITY",
    "H_GAP",
    "LayoutResult",
    "MIN_VIEWBOX_H",
    "MIN_VIEWBOX_W",
    "PageCapacity",
    "PageSlice",
    "PositionedNode",
    "STAFF_BOTTOM_MARGIN",
    "STAFF_GAP",
    "STAFF_H",
    "STAFF_TOP_OFFSET",
    "STAFF_V_STEP",
    "STAFF_W",
    "START_LEFT_X",
    "START_TOP_Y",
    "SubtreeMetrics",
    "V_GAP",
    "ViewBox",
    "assign_coordinates",
    "build_org_chart_svg",
    "compute_adaptive_font_size",
    "compute_layout",
    "compute_subtree_metrics",
    "escape_xml",
    "paginate_tree",
    "wrap_text_lines",
]
