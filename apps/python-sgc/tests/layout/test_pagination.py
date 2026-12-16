"""Pruebas de paginación determinista A4 (paridad con layout/pagination.ts)."""

import json
from pathlib import Path

from sgc_orgchart.domain import DEFAULT_ORG_DATA, OrgNode, normalize_tree
from sgc_orgchart.layout import (
    DEFAULT_PAGE_CAPACITY,
    H_GAP,
    PageCapacity,
    compute_subtree_metrics,
    paginate_tree,
)
from sgc_orgchart.layout.pagination import _combined_width

GOLDEN_PATH = Path(__file__).resolve().parents[4] / "shared" / "schemas" / "golden-trees.json"
GOLDEN = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
LARGE_TREE = normalize_tree(GOLDEN["largeTree41"])
assert LARGE_TREE is not None


def _collect_ids(node: OrgNode, acc: list[str] | None = None) -> list[str]:
    if acc is None:
        acc = []
    acc.append(node.id)
    for child in node.children:
        _collect_ids(child, acc)
    return acc


def test_default_capacity_and_small_tree_single_page() -> None:
    assert DEFAULT_PAGE_CAPACITY.max_width == 1600.0
    assert DEFAULT_PAGE_CAPACITY.max_height == 900.0
    pages = paginate_tree(DEFAULT_ORG_DATA)
    assert len(pages) == 1
    assert pages[0].page_number == 1
    assert len(pages[0].roots) == 1
    assert pages[0].roots[0] is DEFAULT_ORG_DATA


def test_large_tree_splits_in_multiple_pages_without_losing_ids() -> None:
    original_ids = _collect_ids(LARGE_TREE)
    assert len(original_ids) == 41
    pages = paginate_tree(LARGE_TREE)
    assert len(pages) >= 2
    assert [page.page_number for page in pages] == list(range(1, len(pages) + 1))
    ids = [node_id for page in pages for root in page.roots for node_id in _collect_ids(root)]
    assert len(ids) == len(original_ids)
    assert sorted(ids) == sorted(original_ids)
    assert paginate_tree(LARGE_TREE) == pages
    for page in pages:
        metrics = [compute_subtree_metrics(root) for root in page.roots]
        combined = sum(m.subtree_width for m in metrics) + H_GAP * 16.0 * (len(metrics) - 1)
        height = max(m.vertical_span for m in metrics)
        single_fallback = len(page.roots) == 1 and metrics[0].subtree_width > 1600.0
        if not single_fallback:
            assert combined <= 1600.0
            assert height <= 900.0


def test_split_keeps_staff_children_and_leaf_fallback() -> None:
    tree = OrgNode.model_validate(
        {
            "id": "root",
            "title": "GERENTE",
            "style": "primary",
            "type": "line",
            "children": [
                {
                    "id": "staff",
                    "title": "ASESOR",
                    "style": "soft",
                    "type": "staff",
                    "children": [],
                },
                {
                    "id": "line-a",
                    "title": "ÁREA A",
                    "style": "primary",
                    "type": "line",
                    "children": [
                        {
                            "id": "line-a1",
                            "title": "EQUIPO A1",
                            "style": "soft",
                            "type": "line",
                            "children": [],
                        }
                    ],
                },
            ],
        }
    )
    pages = paginate_tree(tree, PageCapacity(max_width=150.0, max_height=130.0))
    assert [node_id for page in pages for root in page.roots for node_id in _collect_ids(root)] == [
        "root",
        "staff",
        "line-a",
        "line-a1",
    ]
    root_copy = pages[0].roots[0]
    assert root_copy.id == "root"
    assert root_copy.title == "GERENTE"
    assert root_copy.style == "primary"
    assert root_copy.type == "line"
    assert [child.id for child in root_copy.children] == ["staff"]

    tiny = paginate_tree(tree, PageCapacity(max_width=5.0, max_height=5.0))
    assert [page.roots[0].id for page in tiny] == ["root", "line-a", "line-a1"]
    assert [child.id for child in tiny[0].roots[0].children] == ["staff"]
    assert tiny[1].roots[0].children == ()
    assert tiny[2].roots[0].id == "line-a1"


def test_leaf_single_node_fallback() -> None:
    leaf = OrgNode.model_validate(
        {
            "id": "leaf",
            "title": "ÚNICO",
            "style": "soft",
            "type": "line",
            "children": [],
        }
    )
    pages = paginate_tree(leaf, PageCapacity(max_width=1.0, max_height=1.0))
    assert len(pages) == 1
    assert pages[0].page_number == 1
    assert pages[0].roots[0] is leaf


def test_combined_width_empty_is_zero() -> None:
    assert _combined_width([]) == 0.0
