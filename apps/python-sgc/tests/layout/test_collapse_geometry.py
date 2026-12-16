"""Pruebas de geometría y SVG para ramas colapsadas (paridad con Web TS)."""

from __future__ import annotations

from sgc_orgchart.domain import DEFAULT_ORG_DATA, OrgNode
from sgc_orgchart.domain.defaults import DEFAULT_COMPANY_THEME, DEFAULT_META
from sgc_orgchart.layout import (
    build_org_chart_svg,
    compute_layout,
    compute_subtree_metrics,
    count_descendants,
)
from sgc_orgchart.ui.a4_preview import build_a4_document_html


def _tree() -> OrgNode:
    return OrgNode(
        id="r",
        title="RAIZ",
        children=(
            OrgNode(
                id="a",
                title="AREA A",
                children=(
                    OrgNode(id="b", title="EQUIPO B"),
                    OrgNode(id="s", title="STAFF S", type="staff"),
                ),
            ),
            OrgNode(id="c", title="AREA C"),
        ),
    )


def _positions(node: object) -> list[tuple[object, ...]]:
    from sgc_orgchart.layout.metrics import PositionedNode

    assert isinstance(node, PositionedNode)
    own: tuple[object, ...] = (node.id, node.x, node.y, node.width, node.height)
    return [
        own,
        *[item for child in node.line_children for item in _positions(child)],
        *[item for child in node.staff_children for item in _positions(child)],
    ]


def test_count_descendants_and_metrics_ignore_leaf_or_unknown_collapsed_ids() -> None:
    tree = _tree()
    assert count_descendants(tree) == 4
    assert count_descendants(tree.children[0]) == 2
    assert count_descendants(tree.children[0].children[0]) == 0
    assert count_descendants(DEFAULT_ORG_DATA) > 0

    base = compute_subtree_metrics(tree)
    assert base.collapsed is False
    assert base.hidden_descendants == 0
    assert compute_subtree_metrics(tree, frozenset()) == base
    assert compute_subtree_metrics(tree, frozenset({"desconocido"})) == base

    leaf_collapsed = compute_subtree_metrics(tree, frozenset({"b"}))
    assert leaf_collapsed.collapsed is False
    assert leaf_collapsed.hidden_descendants == 0

    collapsed_root_metrics = compute_subtree_metrics(tree, frozenset({"a"}))
    assert collapsed_root_metrics.collapsed is False
    collapsed = collapsed_root_metrics.line_children[0]
    assert collapsed.collapsed is True
    assert collapsed.hidden_descendants == 2
    assert collapsed.line_children == ()
    assert collapsed.staff_children == ()


def test_compute_layout_collapsed_matches_pruned_tree_geometry() -> None:
    tree = _tree()
    base_layout = compute_layout(tree)
    assert compute_layout(tree, frozenset()) == base_layout
    assert compute_layout(tree, frozenset({"desconocido"})) == base_layout

    collapsed_layout = compute_layout(tree, frozenset({"a"}))
    root = collapsed_layout.root
    assert [child.id for child in root.line_children] == ["a", "c"]
    node_a = root.line_children[0]
    assert node_a.collapsed is True
    assert node_a.hidden_descendants == 2
    assert node_a.line_children == ()
    assert node_a.staff_children == ()
    assert root.collapsed is False

    area_a = tree.children[0]
    pruned_tree = tree.model_copy(
        update={
            "children": (
                area_a.model_copy(update={"children": ()}),
                tree.children[1],
            )
        }
    )
    pruned_layout = compute_layout(pruned_tree)
    assert collapsed_layout.view_box == pruned_layout.view_box
    assert _positions(collapsed_layout.root) == _positions(pruned_layout.root)

    root_collapsed = compute_layout(tree, frozenset({"r"}))
    assert root_collapsed.root.collapsed is True
    assert root_collapsed.root.hidden_descendants == 4
    assert root_collapsed.root.line_children == ()
    assert root_collapsed.root.staff_children == ()


def test_svg_collapsed_marker_aria_and_standalone_exports_full_tree() -> None:
    tree = _tree()
    collapsed_svg, layout = build_org_chart_svg(tree, collapsed_ids=frozenset({"a"}))
    assert 'data-node-id="a"' in collapsed_svg
    assert 'data-node-id="b"' not in collapsed_svg
    assert 'data-node-id="s"' not in collapsed_svg
    assert "node-collapsed" in collapsed_svg
    assert "org-collapse-circle" in collapsed_svg
    assert "org-collapse-text" in collapsed_svg
    assert ">+2</text>" in collapsed_svg
    assert "2 descendientes ocultos" in collapsed_svg
    assert "org-collapse-circle" in collapsed_svg
    assert "sgc_toggle_collapse" in collapsed_svg
    assert "ondblclick=" in collapsed_svg
    assert layout.root.line_children[0].collapsed is True

    expanded_svg, _ = build_org_chart_svg(tree)
    assert "node-collapsed" not in expanded_svg
    assert "org-collapse-marker" not in expanded_svg
    assert "sgc_toggle_collapse" in expanded_svg
    assert 'data-node-id="b"' in expanded_svg
    assert 'data-node-id="s"' in expanded_svg

    standalone_svg, _ = build_org_chart_svg(
        tree,
        standalone=True,
        collapsed_ids=frozenset({"a"}),
    )
    assert "node-collapsed" not in standalone_svg
    assert 'data-node-id="b"' in standalone_svg
    assert 'data-node-id="s"' in standalone_svg
    assert "sgc_toggle_collapse" not in standalone_svg
    assert "onclick=" not in standalone_svg


def test_a4_preview_passes_collapsed_ids_and_keeps_full_page_count() -> None:
    tree = _tree()
    collapsed_html = build_a4_document_html(
        tree,
        DEFAULT_META,
        "r",
        DEFAULT_COMPANY_THEME,
        collapsed_ids=frozenset({"a"}),
    )
    assert "node-collapsed" in collapsed_html
    assert "org-collapse-marker" in collapsed_html
    assert 'data-node-id="b"' not in collapsed_html
    assert "1 página A4" in collapsed_html

    expanded_html = build_a4_document_html(tree, DEFAULT_META, "r", DEFAULT_COMPANY_THEME)
    assert "node-collapsed" not in expanded_html
    assert 'data-node-id="b"' in expanded_html
