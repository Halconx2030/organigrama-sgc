"""Generador de SVG vectorial SGC (interactivo y autónomo)."""

from __future__ import annotations

from collections.abc import Set as AbstractSet
from html import escape

from sgc_orgchart.domain.defaults import DEFAULT_COMPANY_THEME
from sgc_orgchart.domain.models import CompanyTheme, OrgNode

from .connectors import compute_manual_curve, connector_curve_to_path, group_has_manual_positions
from .constants import BOX_H, BUS_OFFSET, STAFF_H, STAFF_W
from .metrics import LayoutResult, PositionedNode, compute_layout
from .text_fit import compute_adaptive_font_size, wrap_text_lines


def escape_xml(value: str) -> str:
    """Escapa caracteres especiales para inserción segura en XML/SVG."""
    return escape(str(value), quote=True)


def _build_svg_defs(theme: CompanyTheme) -> str:
    is_default = (
        theme.primaryColor.lower() == DEFAULT_COMPANY_THEME.primaryColor
        and theme.highlightColor.lower() == DEFAULT_COMPANY_THEME.highlightColor
        and theme.softColor.lower() == DEFAULT_COMPANY_THEME.softColor
    )

    p_start = "#c7f9e5" if is_default else "#e0f2fe"
    p_mid = theme.primaryColor
    p_end = "#8ab8fc" if is_default else theme.primaryColor

    s_start = "#d5f7ea" if is_default else "#f1f5f9"
    s_end = theme.softColor

    h_start = "#a7f3d0" if is_default else "#dbeafe"
    h_mid = "#93c5fd" if is_default else theme.primaryColor
    h_end = theme.highlightColor

    return (
        "<defs>"
        '<linearGradient id="gradPrimary" x1="0%" y1="50%" x2="100%" y2="50%">'
        f'<stop offset="0%" stop-color="{p_start}" />'
        f'<stop offset="50%" stop-color="{p_mid}" />'
        f'<stop offset="100%" stop-color="{p_end}" />'
        "</linearGradient>"
        '<linearGradient id="gradSoft" x1="0%" y1="0%" x2="0%" y2="100%">'
        f'<stop offset="0%" stop-color="{s_start}" />'
        f'<stop offset="100%" stop-color="{s_end}" />'
        "</linearGradient>"
        '<linearGradient id="gradHighlight" x1="0%" y1="50%" x2="100%" y2="50%">'
        f'<stop offset="0%" stop-color="{h_start}" />'
        f'<stop offset="50%" stop-color="{h_mid}" />'
        f'<stop offset="100%" stop-color="{h_end}" />'
        "</linearGradient>"
        "</defs>"
        "<style>"
        ".org-line { stroke: #1e293b; stroke-width: 1.5; fill: none; stroke-linecap: round; }"
        ".org-label { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; "
        "font-weight: 700; fill: #0f172a; text-anchor: middle; "
        "dominant-baseline: central; pointer-events: none; }"
        ".org-subtitle { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; "
        "font-weight: 500; fill: #334155; text-anchor: middle; "
        "dominant-baseline: central; pointer-events: none; }"
        ".org-subtitle-vacancy { fill: #b91c1c; font-weight: 700; }"
        ".org-badge { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; "
        "font-weight: 700; fill: #0f172a; text-anchor: end; "
        "dominant-baseline: central; pointer-events: none; }"
        ".node-vacancy .node-rect { stroke: #b91c1c; stroke-width: 1.2; }"
        ".org-collapse-circle { fill: #0369a1; stroke: #ffffff; stroke-width: 1; }"
        ".org-collapse-text { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; "
        "font-weight: 700; fill: #ffffff; text-anchor: middle; "
        "dominant-baseline: central; pointer-events: none; }"
        "</style>"
    )


def _staffing_texts(node: PositionedNode) -> tuple[str, str, bool]:
    """Devuelve (subtítulo, badge, es_vacante) para la tarjeta SVG."""
    holder = (node.holder or "").strip()
    vacancies = node.vacancies or 0
    if holder:
        subtitle = holder
    elif vacancies > 0:
        subtitle = "Vacante"
    else:
        subtitle = ""
    if len(subtitle) > 16:
        subtitle = subtitle[:15] + "…"
    badge = ""
    if node.positions is not None:
        occupied = max(node.positions - vacancies, 0)
        badge = f"{occupied}/{node.positions}"
    return subtitle, badge, vacancies > 0


def _create_node_box_svg(
    node: PositionedNode,
    is_staff: bool,
    selected_node_id: str | None = None,
    highlight_color: str = "#0284c7",
    interactive: bool = True,
) -> str:
    x = node.x - node.width / 2.0
    y = node.y
    is_selected = selected_node_id is not None and node.id == selected_node_id

    fill_url = "url(#gradPrimary)"
    stroke_attr = ""
    if node.style == "soft":
        fill_url = "url(#gradSoft)"
    elif node.style == "highlight":
        fill_url = "url(#gradHighlight)"
        stroke_attr = f'stroke="{highlight_color}" stroke-width="1.5"'

    max_chars = 15 if is_staff else 18
    lines = wrap_text_lines(node.title, max_chars)
    subtitle, badge, is_vacancy = _staffing_texts(node)
    has_extra = bool(subtitle or badge)
    font_size = compute_adaptive_font_size(lines, node.width, node.height, is_staff)
    line_height = font_size + 2.2
    total_text_height = (len(lines) - 1) * line_height
    start_y = y + (node.height / 2.0) - (total_text_height / 2.0)
    if has_extra:
        start_y -= 6.0

    text_tags = "".join(
        f'<text class="org-label" x="{node.x}" y="{start_y + idx * line_height}" '
        f'font-size="{font_size:.2f}px">{escape_xml(line)}</text>'
        for idx, line in enumerate(lines)
    )
    if subtitle:
        subtitle_cls = (
            "org-subtitle org-subtitle-vacancy" if subtitle == "Vacante" else "org-subtitle"
        )
        subtitle_x = node.x - (6.0 if badge else 0.0)
        subtitle_y = y + node.height - 10.0
        text_tags += (
            f'<text class="{subtitle_cls}" x="{subtitle_x}" y="{subtitle_y}" '
            f'font-size="5.40px">{escape_xml(subtitle)}</text>'
        )
    if badge:
        badge_y = y + node.height - 10.0
        text_tags += (
            f'<text class="org-badge" x="{x + node.width - 4.0}" y="{badge_y}" '
            f'font-size="5.40px">{escape_xml(badge)}</text>'
        )

    selection_ring = (
        f'<rect class="selection-ring" x="{x - 2}" y="{y - 2}" '
        f'width="{node.width + 4}" height="{node.height + 4}" '
        'rx="8" ry="8" fill="none" stroke="#0369a1" stroke-width="2.5" />'
        if is_selected
        else ""
    )

    selected_cls = " node-selected" if is_selected else ""
    vacancy_cls = " node-vacancy" if is_vacancy else ""
    is_collapsed = node.collapsed and node.hidden_descendants > 0
    collapsed_cls = " node-collapsed" if is_collapsed else ""
    collapse_tags = ""
    if is_collapsed:
        cx = x + node.width - 2.0
        cy = y + 2.0
        collapse_tags = (
            '<g class="org-collapse-marker">'
            f'<circle class="org-collapse-circle" cx="{cx}" cy="{cy}" r="6.5" />'
            f'<text class="org-collapse-text" x="{cx}" y="{cy}" font-size="5.40px">'
            f"+{node.hidden_descendants}</text></g>"
        )
    aria_parts = [node.title]
    if subtitle:
        aria_parts.append(subtitle)
    if badge:
        aria_parts.append(f"{badge} ocupados")
    if is_collapsed:
        aria_parts.append(f"{node.hidden_descendants} descendientes ocultos")
    aria_label = " · ".join(aria_parts)
    if interactive:
        onclick_attr = (
            "onclick=\"emitEvent('sgc_select_node', this.getAttribute('data-node-id'))\" "
        )
        dblclick_attr = (
            "ondblclick=\"event.stopPropagation();"
            "emitEvent('sgc_toggle_collapse', this.getAttribute('data-node-id'))\" "
        )
    else:
        onclick_attr = ""
        dblclick_attr = ""
    return (
        f'<g class="node-group{selected_cls}{vacancy_cls}{collapsed_cls}" '
        f'data-node-id="{escape_xml(node.id)}" '
        f"{onclick_attr}{dblclick_attr}tabindex=\"0\" role=\"button\" "
        f'aria-label="{escape_xml(aria_label)}">'
        f'<rect class="node-rect" x="{x}" y="{y}" width="{node.width}" height="{node.height}" '
        f'rx="6" ry="6" fill="{fill_url}" {stroke_attr} />'
        f"{selection_ring}{text_tags}{collapse_tags}</g>"
    )


def _draw_node_recursive(
    node: PositionedNode,
    lines_buf: list[str],
    nodes_buf: list[str],
    selected_node_id: str | None,
    highlight_color: str,
    interactive: bool,
) -> None:
    parent_bottom_y = node.y + BOX_H
    manual = group_has_manual_positions(node)

    if node.line_children:
        if manual:
            for child in node.line_children:
                curve = compute_manual_curve(node, child)
                lines_buf.append(f'<path class="org-line" d="{connector_curve_to_path(curve)}" />')
        else:
            first_child = node.line_children[0]
            last_child = node.line_children[-1]
            bus_y = first_child.y - BUS_OFFSET
            lines_buf.append(
                f'<line class="org-line" x1="{node.x}" y1="{parent_bottom_y}" '
                f'x2="{node.x}" y2="{bus_y}" />'
            )
            if len(node.line_children) > 1:
                lines_buf.append(
                    f'<line class="org-line" x1="{first_child.x}" y1="{bus_y}" '
                    f'x2="{last_child.x}" y2="{bus_y}" />'
                )
            for child in node.line_children:
                lines_buf.append(
                    f'<line class="org-line" x1="{child.x}" y1="{bus_y}" '
                    f'x2="{child.x}" y2="{child.y}" />'
                )
    elif node.staff_children and not manual:
        last_staff = node.staff_children[-1]
        end_trunk_y = last_staff.y + STAFF_H / 2.0
        lines_buf.append(
            f'<line class="org-line" x1="{node.x}" y1="{parent_bottom_y}" '
            f'x2="{node.x}" y2="{end_trunk_y}" />'
        )

    for staff in node.staff_children:
        if manual:
            curve = compute_manual_curve(node, staff)
            lines_buf.append(f'<path class="org-line" d="{connector_curve_to_path(curve)}" />')
        else:
            mid_y = staff.y + STAFF_H / 2.0
            staff_left_x = staff.x - STAFF_W / 2.0
            lines_buf.append(
                f'<line class="org-line" x1="{node.x}" y1="{mid_y}" '
                f'x2="{staff_left_x}" y2="{mid_y}" />'
            )
        nodes_buf.append(
            _create_node_box_svg(staff, True, selected_node_id, highlight_color, interactive)
        )

    nodes_buf.append(
        _create_node_box_svg(node, False, selected_node_id, highlight_color, interactive)
    )
    for child in node.line_children:
        _draw_node_recursive(
            child, lines_buf, nodes_buf, selected_node_id, highlight_color, interactive
        )


def build_org_chart_svg(
    org_tree: OrgNode,
    selected_node_id: str | None = None,
    theme: CompanyTheme | None = None,
    standalone: bool = False,
    collapsed_ids: AbstractSet[str] = frozenset(),
) -> tuple[str, LayoutResult]:
    """Construye el SVG completo (interactivo o autónomo sin anillo de selección)."""
    effective_collapsed = frozenset() if standalone else collapsed_ids
    layout = compute_layout(org_tree, effective_collapsed)
    active_theme = theme or DEFAULT_COMPANY_THEME
    eff_selected = None if standalone else selected_node_id
    highlight_stroke = (
        "#0284c7"
        if active_theme.highlightColor.lower() == DEFAULT_COMPANY_THEME.highlightColor
        else active_theme.highlightColor
    )

    lines_buf: list[str] = []
    nodes_buf: list[str] = []
    _draw_node_recursive(
        layout.root, lines_buf, nodes_buf, eff_selected, highlight_stroke, not standalone
    )

    vb = layout.view_box
    inner = (
        f"{_build_svg_defs(active_theme)}"
        f'<g id="lines-layer">{"".join(lines_buf)}</g>'
        f'<g id="nodes-layer">{"".join(nodes_buf)}</g>'
    )

    if standalone:
        w_round = round(vb.width)
        h_round = round(vb.height)
        svg = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<svg xmlns="http://www.w3.org/2000/svg" '
            f'viewBox="{vb.x} {vb.y} {vb.width} {vb.height}" '
            f'width="{w_round}" height="{h_round}">'
            f'<rect x="{vb.x}" y="{vb.y}" width="{vb.width}" height="{vb.height}" fill="#ffffff" />'
            f"{inner}</svg>"
        )
        return svg, layout

    svg = (
        f'<svg id="orgSvg" class="w-full h-full select-none" '
        f'viewBox="{vb.x} {vb.y} {vb.width} {vb.height}" '
        f'preserveAspectRatio="xMidYMid meet">{inner}</svg>'
    )
    return svg, layout
