"""Pruebas unitarias de helpers de UI NiceGUI y renderizado A4 offline."""

from sgc_orgchart.domain import (
    create_default_workspace,
    find_node_and_parent,
    get_active_chart,
    get_active_company,
)
from sgc_orgchart.ui import (
    A4_CSS,
    build_a4_document_html,
    collect_all_nodes,
    collect_eligible_parents,
    get_sibling_move_state,
)


def test_a4_css_is_offline_and_has_landscape_print() -> None:
    assert "cdn.tailwindcss.com" not in A4_CSS
    assert "fonts.googleapis.com" not in A4_CSS
    assert "size: A4 landscape" in A4_CSS


def test_build_a4_document_html_and_helpers() -> None:
    ws = create_default_workspace()
    company = get_active_company(ws)
    chart = get_active_chart(ws)

    all_nodes = collect_all_nodes(chart.orgTree)
    assert "root" in all_nodes
    assert "sub-operaciones" in all_nodes
    assert "asist-op" in all_nodes
    assert "[Staff]" in all_nodes["asist-op"]

    html_str = build_a4_document_html(
        chart.orgTree, chart.docMeta, "sub-operaciones", company.theme
    )
    assert "SISTEMA DE GESTIÓN DE CALIDAD" in html_str
    assert "Copia No Controlada" in html_str
    assert "selection-ring" in html_str

    found = find_node_and_parent("sub-operaciones", chart.orgTree)
    assert found is not None
    eligible = collect_eligible_parents(chart.orgTree, found.node)
    assert "root" in eligible
    assert "enc-turno" not in eligible

    can_prev, can_next = get_sibling_move_state(chart.orgTree, "sub-operaciones")
    assert can_prev is True
    assert can_next is True
    assert get_sibling_move_state(chart.orgTree, "root") == (False, False)

    assert "break-after: page" in A4_CSS
    assert "page-break-after: always" in A4_CSS
    assert ".page-indicator" in A4_CSS
    assert 'id="pageIndicator"' in html_str
    assert "El organigrama ocupa 1 página A4" in html_str
    assert 'aria-label="Hoja A4 del organigrama SGC"' in html_str


def test_build_a4_document_html_reports_multiple_pages() -> None:
    import json
    from pathlib import Path

    from sgc_orgchart.domain import normalize_tree

    golden_path = (
        Path(__file__).resolve().parents[4] / "shared" / "schemas" / "golden-trees.json"
    )
    golden = json.loads(golden_path.read_text(encoding="utf-8"))
    large_tree = normalize_tree(golden["largeTree41"])
    assert large_tree is not None

    ws = create_default_workspace()
    company = get_active_company(ws)
    chart = get_active_chart(ws)
    html_str = build_a4_document_html(large_tree, chart.docMeta, "root", company.theme)
    assert "páginas A4" in html_str
    assert "El organigrama ocupa 1 página A4" not in html_str
