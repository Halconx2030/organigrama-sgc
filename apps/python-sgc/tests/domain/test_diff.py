"""Pruebas unitarias del comparador estructural diff_trees y fixture compartido."""

from __future__ import annotations

import json
from pathlib import Path

from sgc_orgchart.domain import OrgNode, diff_trees, normalize_tree

DIFF_FIXTURE_PATH = (
    Path(__file__).resolve().parents[4] / "shared" / "schemas" / "diff-fixtures.json"
)


def _node(
    node_id: str,
    title: str = "CARGO",
    *,
    style: str = "primary",
    node_type: str = "line",
    children: tuple[OrgNode, ...] = (),
    holder: str | None = None,
    positions: int | None = None,
    vacancies: int | None = None,
) -> OrgNode:
    return OrgNode(
        id=node_id,
        title=title,
        style=style,  # type: ignore[arg-type]
        type=node_type,  # type: ignore[arg-type]
        children=children,
        holder=holder,
        positions=positions,
        vacancies=vacancies,
    )


def test_diff_matches_shared_fixture() -> None:
    data = json.loads(DIFF_FIXTURE_PATH.read_text(encoding="utf-8"))
    before = normalize_tree(data["before"])
    after = normalize_tree(data["after"])
    assert before is not None and after is not None
    result = diff_trees(before, after)
    assert result.model_dump(mode="json") == data["expected"]


def test_identical_trees_produce_empty_diff() -> None:
    tree = _node("r", "BASE", children=(_node("a", "ÃREA"),))
    result = diff_trees(tree, tree)
    assert result.model_dump(mode="json") == {
        "added": [],
        "removed": [],
        "moved": [],
        "updated": [],
    }


def test_root_replacement_reports_parent_none_on_added_and_removed() -> None:
    before = _node("viejo", "ANTERIOR", children=(_node("c1", "HIJO"),))
    after = _node("nuevo", "NUEVO", children=(_node("c2", "OTRO"),))
    result = diff_trees(before, after)
    assert [item.model_dump(mode="json") for item in result.added] == [
        {"id": "nuevo", "title": "NUEVO", "parentId": None},
        {"id": "c2", "title": "OTRO", "parentId": "nuevo"},
    ]
    assert [item.model_dump(mode="json") for item in result.removed] == [
        {"id": "viejo", "title": "ANTERIOR", "parentId": None},
        {"id": "c1", "title": "HIJO", "parentId": "viejo"},
    ]
    assert result.moved == ()
    assert result.updated == ()


def test_updated_fields_follow_canonical_order_and_null_clearing() -> None:
    before = _node(
        "r",
        "BASE",
        holder="Ana PÃ©rez",
        positions=2,
        vacancies=1,
        children=(_node("staff", "APOYO", node_type="staff", holder="Luis", positions=1),),
    )
    after = _node(
        "r",
        "BASE",
        style="soft",
        holder=None,
        positions=None,
        vacancies=None,
        children=(
            _node(
                "staff",
                "APOYO EDITADO",
                style="highlight",
                node_type="staff",
                holder="Luis Soto",
                positions=3,
                vacancies=2,
            ),
        ),
    )
    result = diff_trees(before, after)
    assert [item.model_dump(mode="json") for item in result.updated] == [
        {"id": "r", "fields": ["style", "holder", "positions", "vacancies"]},
        {
            "id": "staff",
            "fields": ["title", "style", "holder", "positions", "vacancies"],
        },
    ]
    assert result.added == () and result.removed == () and result.moved == ()


def test_detects_moves_between_parents_without_flagging_order_changes() -> None:
    before = _node(
        "r",
        "BASE",
        children=(
            _node("a", "A", children=(_node("x", "X"),)),
            _node("b", "B"),
        ),
    )
    after = _node(
        "r",
        "BASE",
        children=(
            _node("b", "B", children=(_node("x", "X"),)),
            _node("a", "A"),
        ),
    )
    result = diff_trees(before, after)
    assert [item.model_dump(mode="json") for item in result.moved] == [
        {"id": "x", "fromParent": "a", "toParent": "b"}
    ]
    assert result.updated == ()
    assert result.added == () and result.removed == ()

