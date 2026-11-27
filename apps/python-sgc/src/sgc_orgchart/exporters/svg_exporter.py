"""Exportador vectorial SVG autónomo."""

from __future__ import annotations

from sgc_orgchart.domain.models import CompanyTheme, OrgNode
from sgc_orgchart.layout.svg_builder import build_org_chart_svg


def export_to_svg(org_tree: OrgNode, theme: CompanyTheme | None = None) -> bytes:
    """Genera los bytes UTF-8 de un SVG autónomo sin anillo de selección."""
    svg, _ = build_org_chart_svg(org_tree, selected_node_id=None, theme=theme, standalone=True)
    return svg.encode("utf-8")
