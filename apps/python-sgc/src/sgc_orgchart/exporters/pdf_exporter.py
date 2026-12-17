"""Exportador PDF A4 Horizontal (Landscape) vectorial determinista con ReportLab."""

from __future__ import annotations

import base64
import os
from collections.abc import Callable
from io import BytesIO
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

from sgc_orgchart.domain.defaults import DEFAULT_COMPANY_THEME
from sgc_orgchart.domain.models import CompanyTheme, DocumentMeta, OrgNode
from sgc_orgchart.layout.connectors import (
    ConnectorCurve,
    compute_manual_curve,
    group_has_manual_positions,
)
from sgc_orgchart.layout.constants import BOX_H, BUS_OFFSET, H_GAP, STAFF_H, STAFF_W
from sgc_orgchart.layout.metrics import PositionedNode, compute_layout
from sgc_orgchart.layout.pagination import paginate_tree
from sgc_orgchart.layout.text_fit import compute_adaptive_font_size, wrap_text_lines


def _font_candidates() -> tuple[list[Path], list[Path], list[Path]]:
    """Devuelve fuentes Unicode habituales por sistema, sin dependencias externas."""
    windir = Path(os.environ.get("WINDIR", "C:/Windows"))
    regular = [
        windir / "Fonts" / "arial.ttf",
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/Library/Fonts/Arial.ttf"),
    ]
    bold = [
        windir / "Fonts" / "arialbd.ttf",
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        Path("/Library/Fonts/Arial Bold.ttf"),
    ]
    oblique = [
        windir / "Fonts" / "ariali.ttf",
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf"),
        Path("/Library/Fonts/Arial Italic.ttf"),
    ]
    return regular, bold, oblique


def _register_pdf_fonts() -> tuple[str, str, str]:
    """Registra una familia Unicode si existe; si no, usa Helvetica."""
    regular, bold, oblique = _font_candidates()
    regular_path = next((path for path in regular if path.exists()), None)
    if regular_path is None:
        return "Helvetica", "Helvetica-Bold", "Helvetica-Oblique"

    try:
        pdfmetrics.registerFont(TTFont("SGCUnicode", str(regular_path)))
        bold_path = next((path for path in bold if path.exists()), regular_path)
        oblique_path = next((path for path in oblique if path.exists()), regular_path)
        pdfmetrics.registerFont(TTFont("SGCUnicode-Bold", str(bold_path)))
        pdfmetrics.registerFont(TTFont("SGCUnicode-Oblique", str(oblique_path)))
        return "SGCUnicode", "SGCUnicode-Bold", "SGCUnicode-Oblique"
    except Exception:  # noqa: BLE001 - la fuente es una mejora opcional
        return "Helvetica", "Helvetica-Bold", "Helvetica-Oblique"


FONT_REGULAR, FONT_BOLD, FONT_OBLIQUE = _register_pdf_fonts()


def _clip_text(text: str, font_name: str, font_size: float, max_width: float) -> str:
    """Recorta texto con elipsis según el ancho real disponible en el PDF."""
    if max_width <= 0:
        return ""
    if pdfmetrics.stringWidth(text, font_name, font_size) <= max_width:
        return text
    ellipsis = "..."
    candidate = text
    while candidate and (
        pdfmetrics.stringWidth(candidate + ellipsis, font_name, font_size) > max_width
    ):
        candidate = candidate[:-1]
    return candidate.rstrip() + ellipsis


def _rl_color(hex_str: str) -> colors.Color:
    return colors.HexColor(hex_str)


def _decode_logo_image(data_url: str) -> ImageReader | None:
    if not data_url.startswith("data:image/") or ";base64," not in data_url:
        return None
    try:
        _, b64_part = data_url.split(";base64,", 1)
        raw = base64.b64decode(b64_part)
        return ImageReader(BytesIO(raw))
    except Exception:
        return None


def _draw_sgc_header(
    c: Canvas,
    meta: DocumentMeta,
    page_w: float,
    page_h: float,
    page_num: int = 1,
    total_pages: int = 1,
) -> float:
    margin_x = 9 * mm
    top_y = page_h - 7 * mm
    usable_w = page_w - 2 * margin_x
    header_h = 20 * mm
    bottom_y = top_y - header_h

    c.setStrokeColor(colors.HexColor("#334155"))
    c.setLineWidth(0.75)
    c.rect(margin_x, bottom_y, usable_w, header_h, stroke=1, fill=0)

    col_logo_w = usable_w * 0.15
    col_title_w = usable_w * 0.45
    col_right_x = margin_x + col_logo_w + col_title_w
    col_ver_w = usable_w * 0.22
    mid_y = bottom_y + header_h * 0.5

    # Divisiones verticales y horizontales
    c.line(margin_x + col_logo_w, bottom_y, margin_x + col_logo_w, top_y)
    c.line(col_right_x, bottom_y, col_right_x, top_y)
    c.line(col_right_x, mid_y, margin_x + usable_w, mid_y)
    c.line(col_right_x + col_ver_w, mid_y, col_right_x + col_ver_w, top_y)

    # Logo o texto
    img_reader = _decode_logo_image(meta.logoImage)
    if img_reader is not None:
        c.drawImage(
            img_reader,
            margin_x + 2 * mm,
            bottom_y + 2 * mm,
            width=col_logo_w - 4 * mm,
            height=header_h - 4 * mm,
            preserveAspectRatio=True,
            anchor="c",
            mask="auto",
        )
    else:
        c.setFillColor(colors.HexColor("#0369a1"))
        c.setFont(FONT_BOLD, 11)
        c.drawCentredString(
            margin_x + col_logo_w / 2.0,
            bottom_y + header_h * 0.43,
            _clip_text(meta.logo, FONT_BOLD, 11, col_logo_w - 4 * mm),
        )

    # Título central
    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont(FONT_BOLD, 8.5)
    c.drawCentredString(
        margin_x + col_logo_w + col_title_w / 2.0,
        bottom_y + header_h * 0.62,
        "SISTEMA DE GESTIÓN DE CALIDAD",
    )
    c.setFont(FONT_BOLD, 11)
    c.drawCentredString(
        margin_x + col_logo_w + col_title_w / 2.0, bottom_y + header_h * 0.26, "ORGANIGRAMA"
    )

    # Versión, fecha y página
    c.setFont(FONT_REGULAR, 7)
    c.drawString(col_right_x + 2 * mm, mid_y + 5.5 * mm, f"VERSIÓN: {meta.version}")
    c.drawString(col_right_x + 2 * mm, mid_y + 2 * mm, f"FECHA: {meta.date}")
    c.drawString(
        col_right_x + col_ver_w + 2 * mm,
        mid_y + 4 * mm,
        f"PÁGINA: {page_num} de {total_pages}",
    )

    # Firmas Elaborado / Revisado / Aprobado
    sig_w = (usable_w - col_logo_w - col_title_w) / 3.0
    signatures = [
        ("Elaborado por:", meta.preparedBy, meta.preparedRole),
        ("Revisado por:", meta.reviewedBy, meta.reviewedRole),
        ("Aprobado por:", meta.approvedBy, meta.approvedRole),
    ]
    for idx, (label, person, role) in enumerate(signatures):
        sx = col_right_x + idx * sig_w
        if idx > 0:
            c.line(sx, bottom_y, sx, mid_y)
        c.setFont(FONT_BOLD, 5.8)
        c.drawString(sx + 1.5 * mm, bottom_y + 6.3 * mm, label)
        c.setFont(FONT_REGULAR, 5.8)
        max_sig_w = sig_w - 3 * mm
        c.drawString(
            sx + 1.5 * mm,
            bottom_y + 3.8 * mm,
            _clip_text(person, FONT_REGULAR, 5.8, max_sig_w),
        )
        c.drawString(
            sx + 1.5 * mm,
            bottom_y + 1.3 * mm,
            _clip_text(role, FONT_REGULAR, 5.8, max_sig_w),
        )

    return bottom_y


def _draw_sgc_footer(c: Canvas, meta: DocumentMeta, page_w: float) -> float:
    margin_x = 9 * mm
    bottom_y = 7 * mm
    usable_w = page_w - 2 * margin_x
    table_w = usable_w * 0.68
    visible_versions = meta.versions[-4:]
    row_h = 4.2 * mm
    total_h = (len(visible_versions) + 1) * row_h

    c.setStrokeColor(colors.HexColor("#475569"))
    c.setLineWidth(0.6)
    c.setFillColor(colors.HexColor("#e2e8f0"))
    c.rect(margin_x, bottom_y + len(visible_versions) * row_h, table_w, row_h, stroke=1, fill=1)

    col_ratios = [0.10, 0.56, 0.20, 0.14]
    headers = ["Versión", "Cambios realizados", "Responsable", "Fecha"]
    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont(FONT_BOLD, 6.2)

    cx = margin_x
    for ratio, title in zip(col_ratios, headers, strict=True):
        w = table_w * ratio
        c.rect(cx, bottom_y + len(visible_versions) * row_h, w, row_h, stroke=1, fill=0)
        c.drawString(cx + 1.5 * mm, bottom_y + len(visible_versions) * row_h + 1.3 * mm, title)
        cx += w

    for r_idx, entry in enumerate(visible_versions):
        ry = bottom_y + (len(visible_versions) - 1 - r_idx) * row_h
        is_last = r_idx == len(visible_versions) - 1
        c.setFont(FONT_BOLD if is_last else FONT_REGULAR, 5.8)
        values = [entry.ver, entry.desc, entry.resp, entry.date]
        cx = margin_x
        for ratio, val in zip(col_ratios, values, strict=True):
            w = table_w * ratio
            c.rect(cx, ry, w, row_h, stroke=1, fill=0)
            c.drawString(
                cx + 1.5 * mm,
                ry + 1.3 * mm,
                _clip_text(val, FONT_BOLD if is_last else FONT_REGULAR, 5.8, w - 3 * mm),
            )
            cx += w

    c.setFillColor(colors.HexColor("#475569"))
    c.setFont(FONT_OBLIQUE, 6.5)
    c.drawRightString(
        margin_x + usable_w,
        bottom_y + 1.5 * mm,
        "La impresión o copia de este documento constituye una Copia No Controlada.",
    )
    return bottom_y + total_h


def _draw_continued_footer(c: Canvas, page_w: float, next_page: int) -> float:
    """Pie reducido para páginas intermedias con aviso de continuación."""
    margin_x = 9 * mm
    bottom_y = 7 * mm
    usable_w = page_w - 2 * margin_x

    c.setStrokeColor(colors.HexColor("#475569"))
    c.setLineWidth(0.6)
    c.line(margin_x, bottom_y + 5.5 * mm, margin_x + usable_w, bottom_y + 5.5 * mm)

    c.setFillColor(colors.HexColor("#475569"))
    c.setFont(FONT_OBLIQUE, 6.5)
    c.drawString(margin_x, bottom_y + 1.5 * mm, f"Continúa en página {next_page}")
    c.drawRightString(
        margin_x + usable_w,
        bottom_y + 1.5 * mm,
        "La impresión o copia de este documento constituye una Copia No Controlada.",
    )
    return bottom_y + 8 * mm


def _draw_pdf_box(
    c: Canvas,
    node: PositionedNode,
    is_staff: bool,
    theme: CompanyTheme,
    origin_x: float,
    origin_top_y: float,
    vb_x: float,
    scale: float,
    vb_y: float = 0.0,
) -> None:
    bx = origin_x + (node.x - node.width / 2.0 - vb_x) * scale
    by_top = origin_top_y - (node.y - vb_y) * scale
    bw = node.width * scale
    bh = node.height * scale
    by = by_top - bh

    fill_hex = theme.primaryColor
    if node.style == "soft":
        fill_hex = theme.softColor
    elif node.style == "highlight":
        fill_hex = theme.highlightColor

    c.setFillColor(_rl_color(fill_hex))
    stroke_col = (
        _rl_color(theme.highlightColor) if node.style == "highlight" else colors.HexColor("#334155")
    )
    c.setStrokeColor(stroke_col)
    c.setLineWidth(1.0 if node.style == "highlight" else 0.4)
    c.roundRect(bx, by, bw, bh, radius=4 * scale, stroke=1, fill=1)

    lines = wrap_text_lines(node.title, 15 if is_staff else 18)
    raw_font = compute_adaptive_font_size(lines, node.width, node.height, is_staff)
    font_pt = raw_font * scale
    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont(FONT_BOLD, max(4.0, font_pt))
    line_h = (raw_font + 2.2) * scale
    total_h = (len(lines) - 1) * line_h
    center_y = by + bh / 2.0 + total_h / 2.0 - font_pt * 0.35
    for idx, line in enumerate(lines):
        c.drawCentredString(bx + bw / 2.0, center_y - idx * line_h, line)


def _draw_pdf_curve(
    c: Canvas,
    curve: ConnectorCurve,
    to_px: Callable[[float], float],
    to_py: Callable[[float], float],
) -> None:
    """Dibuja una curva Bézier cúbica con la transformación de la página."""
    path = c.beginPath()
    path.moveTo(to_px(curve.start.x), to_py(curve.start.y))
    path.curveTo(
        to_px(curve.c1.x),
        to_py(curve.c1.y),
        to_px(curve.c2.x),
        to_py(curve.c2.y),
        to_px(curve.end.x),
        to_py(curve.end.y),
    )
    c.drawPath(path, stroke=1, fill=0)


def _draw_pdf_manual_connectors(
    c: Canvas,
    node: PositionedNode,
    to_px: Callable[[float], float],
    to_py: Callable[[float], float],
) -> None:
    for child in node.line_children:
        _draw_pdf_curve(c, compute_manual_curve(node, child), to_px, to_py)
    for staff in node.staff_children:
        _draw_pdf_curve(c, compute_manual_curve(node, staff), to_px, to_py)


def _draw_pdf_legacy_connectors(
    c: Canvas,
    node: PositionedNode,
    to_px: Callable[[float], float],
    to_py: Callable[[float], float],
) -> None:
    p_bottom = to_py(node.y + BOX_H)
    nx = to_px(node.x)
    if node.line_children:
        first_c = node.line_children[0]
        last_c = node.line_children[-1]
        bus_y = to_py(first_c.y - BUS_OFFSET)
        c.line(nx, p_bottom, nx, bus_y)
        if len(node.line_children) > 1:
            c.line(to_px(first_c.x), bus_y, to_px(last_c.x), bus_y)
        for child in node.line_children:
            cx = to_px(child.x)
            c.line(cx, bus_y, cx, to_py(child.y))
    elif node.staff_children:
        last_s = node.staff_children[-1]
        c.line(nx, p_bottom, nx, to_py(last_s.y + STAFF_H / 2.0))

    for staff in node.staff_children:
        mid_y = to_py(staff.y + STAFF_H / 2.0)
        c.line(nx, mid_y, to_px(staff.x - STAFF_W / 2.0), mid_y)


def _draw_pdf_tree(
    c: Canvas,
    node: PositionedNode,
    theme: CompanyTheme,
    origin_x: float,
    origin_top_y: float,
    vb_x: float,
    scale: float,
    vb_y: float = 0.0,
) -> None:
    def to_px(svg_x: float) -> float:
        return origin_x + (svg_x - vb_x) * scale

    def to_py(svg_y: float) -> float:
        return origin_top_y - (svg_y - vb_y) * scale

    c.setStrokeColor(colors.HexColor("#1e293b"))
    c.setLineWidth(max(0.5, 1.2 * scale))
    if group_has_manual_positions(node):
        _draw_pdf_manual_connectors(c, node, to_px, to_py)
    else:
        _draw_pdf_legacy_connectors(c, node, to_px, to_py)

    for staff in node.staff_children:
        _draw_pdf_box(c, staff, True, theme, origin_x, origin_top_y, vb_x, scale, vb_y=vb_y)

    _draw_pdf_box(c, node, False, theme, origin_x, origin_top_y, vb_x, scale, vb_y=vb_y)
    for child in node.line_children:
        _draw_pdf_tree(c, child, theme, origin_x, origin_top_y, vb_x, scale, vb_y=vb_y)


def export_to_pdf(
    org_tree: OrgNode,
    doc_meta: DocumentMeta,
    theme: CompanyTheme | None = None,
) -> bytes:
    """Genera un PDF A4 Horizontal vectorial multipágina con encabezado y pie SGC."""
    active_theme = theme or DEFAULT_COMPANY_THEME
    page_w, page_h = landscape(A4)
    buf = BytesIO()
    c = Canvas(buf, pagesize=(page_w, page_h))

    pages = paginate_tree(org_tree)
    total_pages = len(pages)
    margin_x = 9 * mm
    avail_w = page_w - 2 * margin_x

    for page in pages:
        page_num = page.page_number
        header_bottom = _draw_sgc_header(
            c, doc_meta, page_w, page_h, page_num, total_pages
        )
        if page_num == total_pages:
            footer_top = _draw_sgc_footer(c, doc_meta, page_w)
        else:
            footer_top = _draw_continued_footer(c, page_w, page_num + 1)

        avail_h = max(40.0, header_bottom - footer_top - 6 * mm)
        layouts = [compute_layout(root) for root in page.roots]
        combined_width = sum(layout.view_box.width for layout in layouts)
        if len(layouts) > 1:
            combined_width += H_GAP * (len(layouts) - 1)
        combined_height = max(layout.view_box.height for layout in layouts)

        scale = min(avail_w / combined_width, avail_h / combined_height)
        scaled_width = combined_width * scale
        scaled_height = combined_height * scale
        origin_x = margin_x + (avail_w - scaled_width) / 2.0
        origin_top_y = footer_top + 3 * mm + (avail_h + scaled_height) / 2.0

        cursor_x = origin_x
        for layout in layouts:
            vb = layout.view_box
            _draw_pdf_tree(
                c,
                layout.root,
                active_theme,
                cursor_x,
                origin_top_y,
                vb.x,
                scale,
                vb_y=vb.y,
            )
            cursor_x += (vb.width + H_GAP) * scale

        c.showPage()

    c.save()
    return buf.getvalue()
