"""Exportador PNG de alta resolución (resvg-py si está disponible o Pillow puro)."""

from __future__ import annotations

from io import BytesIO

from PIL import Image, ImageDraw, ImageFont

from sgc_orgchart.domain.defaults import DEFAULT_COMPANY_THEME
from sgc_orgchart.domain.models import CompanyTheme, OrgNode
from sgc_orgchart.layout.constants import BOX_H, BUS_OFFSET, STAFF_H, STAFF_W
from sgc_orgchart.layout.metrics import PositionedNode, compute_layout
from sgc_orgchart.layout.svg_builder import build_org_chart_svg
from sgc_orgchart.layout.text_fit import compute_adaptive_font_size, wrap_text_lines


def _hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    cleaned = hex_color.lstrip("#")
    return (
        int(cleaned[0:2], 16),
        int(cleaned[2:4], 16),
        int(cleaned[4:6], 16),
    )


def _fill_for_style(style: str, theme: CompanyTheme) -> tuple[int, int, int]:
    if style == "soft":
        return _hex_to_rgb(theme.softColor)
    if style == "highlight":
        return _hex_to_rgb(theme.highlightColor)
    return _hex_to_rgb(theme.primaryColor)


def _draw_node_pillow(
    draw: ImageDraw.ImageDraw,
    node: PositionedNode,
    is_staff: bool,
    theme: CompanyTheme,
    offset_x: float,
    scale: float,
) -> None:
    x0 = (node.x - node.width / 2.0 - offset_x) * scale
    y0 = node.y * scale
    x1 = (node.x + node.width / 2.0 - offset_x) * scale
    y1 = (node.y + node.height) * scale

    fill_rgb = _fill_for_style(node.style, theme)
    outline_rgb = _hex_to_rgb(theme.highlightColor) if node.style == "highlight" else (30, 41, 59)
    stroke_w = max(1, round(1.5 * scale))
    draw.rounded_rectangle(
        [x0, y0, x1, y1], radius=6 * scale, fill=fill_rgb, outline=outline_rgb, width=stroke_w
    )

    lines = wrap_text_lines(node.title, 15 if is_staff else 18)
    font_px = compute_adaptive_font_size(lines, node.width, node.height, is_staff) * scale
    try:
        font: ImageFont.FreeTypeFont | ImageFont.ImageFont = ImageFont.truetype(
            "arial.ttf", max(8, round(font_px))
        )
    except OSError:
        font = ImageFont.load_default()

    line_h = font_px + 2.2 * scale
    total_h = (len(lines) - 1) * line_h
    start_y = (y0 + y1) / 2.0 - total_h / 2.0
    center_x = (x0 + x1) / 2.0

    for idx, line in enumerate(lines):
        draw.text(
            (center_x, start_y + idx * line_h), line, fill=(15, 23, 42), font=font, anchor="mm"
        )


def _draw_recursive_pillow(
    draw: ImageDraw.ImageDraw,
    node: PositionedNode,
    theme: CompanyTheme,
    offset_x: float,
    scale: float,
) -> None:
    line_rgb = (30, 41, 59)
    line_w = max(1, round(1.5 * scale))
    parent_bottom_y = (node.y + BOX_H) * scale
    node_cx = (node.x - offset_x) * scale

    if node.line_children:
        first_c = node.line_children[0]
        last_c = node.line_children[-1]
        bus_y = (first_c.y - BUS_OFFSET) * scale
        draw.line([(node_cx, parent_bottom_y), (node_cx, bus_y)], fill=line_rgb, width=line_w)
        if len(node.line_children) > 1:
            draw.line(
                [((first_c.x - offset_x) * scale, bus_y), ((last_c.x - offset_x) * scale, bus_y)],
                fill=line_rgb,
                width=line_w,
            )
        for child in node.line_children:
            cx = (child.x - offset_x) * scale
            draw.line([(cx, bus_y), (cx, child.y * scale)], fill=line_rgb, width=line_w)
    elif node.staff_children:
        last_s = node.staff_children[-1]
        end_y = (last_s.y + STAFF_H / 2.0) * scale
        draw.line([(node_cx, parent_bottom_y), (node_cx, end_y)], fill=line_rgb, width=line_w)

    for staff in node.staff_children:
        mid_y = (staff.y + STAFF_H / 2.0) * scale
        staff_lx = (staff.x - STAFF_W / 2.0 - offset_x) * scale
        draw.line([(node_cx, mid_y), (staff_lx, mid_y)], fill=line_rgb, width=line_w)
        _draw_node_pillow(draw, staff, True, theme, offset_x, scale)

    _draw_node_pillow(draw, node, False, theme, offset_x, scale)
    for child in node.line_children:
        _draw_recursive_pillow(draw, child, theme, offset_x, scale)


def export_to_png(
    org_tree: OrgNode,
    theme: CompanyTheme | None = None,
    scale: float = 2.0,
) -> bytes:
    """Rasteriza el organigrama a PNG de alta resolución (resvg-py o Pillow)."""
    active_theme = theme or DEFAULT_COMPANY_THEME
    try:
        import resvg_py  # type: ignore[import-not-found]

        svg_str, _ = build_org_chart_svg(org_tree, theme=active_theme, standalone=True)
        png_bytes: bytes = resvg_py.svg_to_bytes(svg_string=svg_str, zoom=round(scale))
        return png_bytes
    except Exception:
        layout = compute_layout(org_tree)
        vb = layout.view_box
        img_w = max(1, round(vb.width * scale))
        img_h = max(1, round(vb.height * scale))
        image = Image.new("RGB", (img_w, img_h), color=(255, 255, 255))
        draw = ImageDraw.Draw(image)
        _draw_recursive_pillow(draw, layout.root, active_theme, vb.x, scale)
        buf = BytesIO()
        image.save(buf, format="PNG")
        return buf.getvalue()
