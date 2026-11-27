"""Pruebas geométricas del motor de layout SVG, incluyendo Hypothesis."""

import json
from pathlib import Path

from hypothesis import given, settings
from hypothesis import strategies as st

from sgc_orgchart.domain import DEFAULT_ORG_DATA, OrgNode, normalize_tree
from sgc_orgchart.layout import BUS_OFFSET, PositionedNode, compute_layout

GOLDEN_PATH = Path(__file__).resolve().parents[4] / "shared" / "schemas" / "golden-trees.json"
GOLDEN = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


def _collect_boxes(node: PositionedNode) -> list[tuple[str, float, float, float, float]]:
    boxes = [
        (
            node.id,
            node.x - node.width / 2.0,
            node.x + node.width / 2.0,
            node.y,
            node.y + node.height,
        )
    ]
    for st_node in node.staff_children:
        boxes.append(
            (
                st_node.id,
                st_node.x - st_node.width / 2.0,
                st_node.x + st_node.width / 2.0,
                st_node.y,
                st_node.y + st_node.height,
            )
        )
    for child in node.line_children:
        boxes.extend(_collect_boxes(child))
    return boxes


def _assert_no_overlaps(root: PositionedNode) -> None:
    boxes = _collect_boxes(root)
    for i, a in enumerate(boxes):
        for b in boxes[i + 1 :]:
            overlap_x = a[1] < b[2] and a[2] > b[1]
            overlap_y = a[3] < b[4] and a[4] > b[3]
            assert not (overlap_x and overlap_y), f"Solapamiento entre {a[0]} y {b[0]}"


def _assert_bus_lines_clear_staff(node: PositionedNode) -> None:
    if node.line_children:
        bus_y = node.line_children[0].y - BUS_OFFSET
        for st_node in node.staff_children:
            assert bus_y > st_node.y + st_node.height
    for child in node.line_children:
        _assert_bus_lines_clear_staff(child)


def test_default_and_stress_trees_have_zero_overlaps() -> None:
    layout = compute_layout(DEFAULT_ORG_DATA)
    _assert_no_overlaps(layout.root)
    _assert_bus_lines_clear_staff(layout.root)
    assert layout.view_box.width >= 900.0
    assert layout.view_box.height >= 420.0

    stress_tree = normalize_tree(GOLDEN["stressTree5Levels"])
    assert stress_tree is not None
    stress_layout = compute_layout(stress_tree)
    _assert_no_overlaps(stress_layout.root)
    _assert_bus_lines_clear_staff(stress_layout.root)


def _tree_strategy(depth: int = 0) -> st.SearchStrategy[OrgNode]:
    if depth >= 3:
        return st.builds(
            lambda idx, rtype: OrgNode(
                id=f"n-{depth}-{idx}",
                title=f"CARGO {idx}",
                style="primary",
                type=rtype,
                children=(),
            ),
            st.integers(min_value=1, max_value=9999),
            st.sampled_from(["line", "staff"]),
        )
    return st.builds(
        lambda idx, children: OrgNode(
            id=f"n-{depth}-{idx}",
            title=f"AREA {idx}",
            style="primary",
            type="line",
            children=tuple(children),
        ),
        st.integers(min_value=1, max_value=9999),
        st.lists(_tree_strategy(depth + 1), min_size=0, max_size=4),
    )


@settings(max_examples=40)
@given(tree=_tree_strategy(0))
def test_hypothesis_random_trees_never_overlap(tree: OrgNode) -> None:
    """Invariante matemática: ningún árbol aleatorio con staff produce solapamientos AABB."""
    normalized = normalize_tree(tree.model_dump())
    assert normalized is not None
    layout = compute_layout(normalized)
    _assert_no_overlaps(layout.root)
    _assert_bus_lines_clear_staff(layout.root)
