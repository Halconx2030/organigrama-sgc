"""Pruebas unitarias de operaciones sobre el árbol jerárquico."""

import pytest

from sgc_orgchart.domain import (
    DEFAULT_ORG_DATA,
    CycleDetectedError,
    RootNodeError,
    StaffCannotHaveChildrenError,
    add_child_node,
    delete_node,
    find_node_and_parent,
    is_descendant,
    move_sibling,
    reparent_node,
    update_node,
)


def test_find_and_descendant() -> None:
    found = find_node_and_parent("enc-turno", DEFAULT_ORG_DATA)
    assert found is not None
    assert found.node.title == "ENCARGADO DE TURNO"
    assert found.parent is not None and found.parent.id == "sup-zonal"
    assert is_descendant(DEFAULT_ORG_DATA, "aux-op") is True
    assert is_descendant(DEFAULT_ORG_DATA, "unknown") is False


def test_move_sibling_only_within_same_type() -> None:
    moved = move_sibling(DEFAULT_ORG_DATA, "adm-cert", 1)
    jefe = find_node_and_parent("jefe-procesos", moved)
    assert jefe is not None
    line_ids = [c.id for c in jefe.node.children if c.type == "line"]
    assert line_ids == ["analista-remu", "adm-cert", "analista-rrhh"]


def test_reparent_rejects_cycles_and_staff_targets() -> None:
    with pytest.raises(CycleDetectedError):
        reparent_node(DEFAULT_ORG_DATA, "sub-operaciones", "enc-turno")

    with pytest.raises(StaffCannotHaveChildrenError):
        reparent_node(DEFAULT_ORG_DATA, "jefa-cuentas", "asist-op")


def test_reparent_valid_and_immutable() -> None:
    updated = reparent_node(DEFAULT_ORG_DATA, "jefa-cuentas", "sub-operaciones")
    parent = find_node_and_parent("sub-operaciones", updated)
    assert parent is not None
    assert any(c.id == "jefa-cuentas" for c in parent.node.children)
    assert any(c.id == "jefa-cuentas" for c in DEFAULT_ORG_DATA.children)


def test_add_delete_and_update_node_rules() -> None:
    with pytest.raises(StaffCannotHaveChildrenError):
        add_child_node(DEFAULT_ORG_DATA, "asist-op", "line")

    added_tree, new_id = add_child_node(DEFAULT_ORG_DATA, "jefa-cuentas", "staff", "new-staff")
    assert find_node_and_parent(new_id, added_tree) is not None

    with pytest.raises(RootNodeError):
        delete_node(added_tree, "root")

    deleted_tree, parent_id = delete_node(added_tree, new_id)
    assert parent_id == "jefa-cuentas"
    assert find_node_and_parent(new_id, deleted_tree) is None

    with pytest.raises(StaffCannotHaveChildrenError):
        update_node(DEFAULT_ORG_DATA, "jefe-procesos", relation_type="staff")

    leaf = update_node(DEFAULT_ORG_DATA, "asist-com", title="EJECUTIVO COMERCIAL", style="soft")
    updated_leaf = find_node_and_parent("asist-com", leaf)
    assert updated_leaf is not None
    assert updated_leaf.node.title == "EJECUTIVO COMERCIAL"
