"""Pruebas del estado de vista de colapso y sus callbacks de página."""

from __future__ import annotations

from types import SimpleNamespace

from sgc_orgchart.domain import OrgNode
from sgc_orgchart.ui.collapse import (
    COLLAPSE_SHORTCUT_SCRIPT,
    build_collapse_callbacks,
    collapse_all_branches,
    collect_collapsible_ids,
    expand_all_branches,
    expand_ancestors,
    toggle_branch,
)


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


class _FakeService:
    def __init__(self, tree: OrgNode, selected_node_id: str) -> None:
        self.active_chart = SimpleNamespace(orgTree=tree)
        self.selected_node_id = selected_node_id
        self.selected_calls: list[str] = []

    def select_node(self, node_id: str) -> bool:
        self.selected_calls.append(node_id)
        self.selected_node_id = node_id
        return True


def test_collect_and_expand_ancestors_only_removes_ancestors_of_selection() -> None:
    tree = _tree()
    assert collect_collapsible_ids(tree) == frozenset({"r", "a"})
    assert collect_collapsible_ids(OrgNode(id="l", title="HOJA")) == frozenset()

    assert expand_ancestors(frozenset(), tree, "b") == frozenset()
    assert expand_ancestors(frozenset({"r", "a"}), tree, "b") == frozenset()
    assert expand_ancestors(frozenset({"r", "a"}), tree, "r") == frozenset({"r", "a"})
    assert expand_ancestors(frozenset({"r", "a"}), tree, "c") == frozenset({"a"})
    assert expand_ancestors(frozenset({"r"}), tree, "inexistente") == frozenset({"r"})


def test_toggle_branch_validates_and_keeps_selection_visible() -> None:
    tree = _tree()
    ids, selected, message = toggle_branch(frozenset(), tree, "inexistente", "c")
    assert (ids, selected, message) == (frozenset(), "c", "Cargo no encontrado.")

    ids, selected, message = toggle_branch(frozenset(), tree, "b", "c")
    assert ids == frozenset()
    assert selected == "c"
    assert message == "Este cargo no tiene ramas para colapsar."

    ids, selected, message = toggle_branch(frozenset(), tree, "a", "b")
    assert ids == frozenset({"a"})
    assert selected == "a"
    assert message == "Rama colapsada"

    ids, selected, message = toggle_branch(frozenset({"a"}), tree, "r", "r")
    assert ids == frozenset({"a", "r"})
    assert selected == "r"
    assert message == "Rama colapsada"

    ids, selected, message = toggle_branch(frozenset({"a", "r"}), tree, "r", "r")
    assert ids == frozenset({"a"})
    assert selected == "r"
    assert message == "Rama expandida"


def test_collapse_and_expand_all_branches() -> None:
    tree = _tree()
    ids, selected, message = collapse_all_branches(tree, "b")
    assert ids == frozenset({"r", "a"})
    assert selected == "r"
    assert message == "Ramas colapsadas"

    ids, selected, message = collapse_all_branches(tree, "r")
    assert selected == "r"

    leaf = OrgNode(id="l", title="HOJA")
    assert collapse_all_branches(leaf, "l") == (
        frozenset(),
        "l",
        "No hay ramas para colapsar.",
    )
    assert expand_all_branches("r") == (frozenset(), "r", "Ramas expandidas")


def test_build_collapse_callbacks_applies_state_service_and_notifications() -> None:
    tree = _tree()
    service = _FakeService(tree, selected_node_id="b")
    state: dict[str, frozenset[str]] = {"ids": frozenset()}
    notices: list[str] = []
    refreshes: list[bool] = []
    toggle_node, toggle_selected, collapse_all, expand_all = build_collapse_callbacks(
        service,
        state,
        lambda: refreshes.append(True),
        notices.append,
    )

    toggle_selected()
    assert state["ids"] == frozenset()
    assert notices[-1] == "Este cargo no tiene ramas para colapsar."
    assert service.selected_calls == []
    assert len(refreshes) == 1

    toggle_node("a")
    assert state["ids"] == frozenset({"a"})
    assert service.selected_calls == ["a"]
    assert service.selected_node_id == "a"
    assert notices[-1] == "Rama colapsada"
    assert len(refreshes) == 2

    toggle_node("a")
    assert state["ids"] == frozenset()
    assert notices[-1] == "Rama expandida"
    assert service.selected_calls == ["a"]
    assert len(refreshes) == 3

    collapse_all()
    assert state["ids"] == frozenset({"r", "a"})
    assert service.selected_calls == ["a", "r"]
    assert notices[-1] == "Ramas colapsadas"

    expand_all()
    assert state["ids"] == frozenset()
    assert service.selected_calls == ["a", "r"]
    assert notices[-1] == "Ramas expandidas"

    toggle_node("inexistente")
    assert state["ids"] == frozenset()
    assert notices[-1] == "Cargo no encontrado."


def test_collapse_shortcut_script_is_documented_and_targets_selected_node() -> None:
    assert "keydown" in COLLAPSE_SHORTCUT_SCRIPT
    assert "node-selected" in COLLAPSE_SHORTCUT_SCRIPT
    assert "dblclick" in COLLAPSE_SHORTCUT_SCRIPT
    assert "isContentEditable" in COLLAPSE_SHORTCUT_SCRIPT
