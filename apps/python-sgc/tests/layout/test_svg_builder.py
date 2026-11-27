"""Pruebas unitarias de ajuste de texto y builder SVG."""

from sgc_orgchart.domain import DEFAULT_ORG_DATA, CompanyTheme
from sgc_orgchart.layout import (
    build_org_chart_svg,
    compute_adaptive_font_size,
    escape_xml,
    wrap_text_lines,
)


def test_wrap_text_and_adaptive_font() -> None:
    assert wrap_text_lines("   ") == ["SIN NOMBRE"]
    lines = wrap_text_lines(
        "SUPERVISOR ZONAL ADMINISTRADOR DE CONTRATO Y OPERACIONES ESPECIALES", 15
    )
    assert len(lines) <= 4
    assert all(len(w) <= 10 for w in wrap_text_lines("ANTICONSTITUCIONALIDAD", 10))
    assert compute_adaptive_font_size(["GERENTE"], 122.0, 44.0, False) <= 9.2
    assert compute_adaptive_font_size(["ASISTENTE"], 104.0, 38.0, True) <= 8.2


def test_svg_builder_interactive_and_standalone() -> None:
    assert escape_xml('<A & "B">') == "&lt;A &amp; &quot;B&quot;&gt;"

    interactive_svg, _ = build_org_chart_svg(
        DEFAULT_ORG_DATA, selected_node_id="sub-operaciones", standalone=False
    )
    assert "selection-ring" in interactive_svg

    custom_theme = CompanyTheme(
        primaryColor="#fde68a", highlightColor="#f59e0b", softColor="#fef3c7"
    )
    standalone_svg, _ = build_org_chart_svg(DEFAULT_ORG_DATA, theme=custom_theme, standalone=True)
    assert '<?xml version="1.0" encoding="UTF-8"?>' in standalone_svg
    assert "selection-ring" not in standalone_svg
    assert "#fde68a" in standalone_svg
    assert "#f59e0b" in standalone_svg
