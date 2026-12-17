"""Pruebas de posiciones manuales en dominio, layout y exportadores."""

from __future__ import annotations

import math
from types import SimpleNamespace

import pytest

from sgc_orgchart.domain import (
    DEFAULT_META,
    DEFAULT_ORG_DATA,
    EntityNotFoundError,
    NodePosition,
    OrgNode,
    ValidationError,
    clear_all_positions,
    clear_positions,
    find_node_and_parent,
    normalize_tree,
    reparent_node,
    set_node_position,
    tree_has_manual_positions,
    update_node,
)
from sgc_orgchart.exporters import export_to_pdf, export_to_png, export_to_svg
from sgc_orgchart.layout.connectors import (
    compute_manual_curve,
    connector_curve_to_path,
    group_has_manual_positions,
)
from sgc_orgchart.layout.metrics import compute_layout
from sgc_orgchart.layout.svg_builder import build_org_chart_svg


def _tree_with_positions() -> OrgNode:
    tree = set_node_position(DEFAULT_ORG_DATA, "root", 500, 20)
    tree = set_node_position(tree, "jefe-procesos", 250.126, 180.554)
    return set_node_position(tree, "jefa-cuentas", 850, 230)


def test_set_node_position_rounds_validates_and_clears() -> None:
    moved = set_node_position(DEFAULT_ORG_DATA, "adm-cert", 123.456, 78.9)
    node = find_node_and_parent("adm-cert", moved)
    assert node is not None and node.node.position is not None
    assert node.node.position.x == pytest.approx(123.46)
    assert node.node.position.y == pytest.approx(78.9)

    zero = set_node_position(DEFAULT_ORG_DATA, "adm-cert", -0.001, 0.004)
    found_zero = find_node_and_parent("adm-cert", zero)
    assert found_zero is not None and found_zero.node.position is not None
    assert found_zero.node.position.x == 0.0
    assert found_zero.node.position.y == 0.0

    for bad_x, bad_y in [
        (True, 1),
        (1, False),
        ("1", 2),
        (1, "2"),
        (math.inf, 1),
        (1, math.nan),
    ]:
        with pytest.raises(ValidationError):
            set_node_position(DEFAULT_ORG_DATA, "adm-cert", bad_x, bad_y)  # type: ignore[arg-type]

    with pytest.raises(EntityNotFoundError):
        set_node_position(DEFAULT_ORG_DATA, "no-existe", 1, 1)

    assert tree_has_manual_positions(DEFAULT_ORG_DATA) is False
    assert tree_has_manual_positions(moved) is True
    assert tree_has_manual_positions(
        DEFAULT_ORG_DATA.model_copy(
            update={
                "children": (
                    DEFAULT_ORG_DATA.children[0].model_copy(
                        update={"position": NodePosition(x=1, y=2)}
                    ),
                    *DEFAULT_ORG_DATA.children[1:],
                )
            }
        )
    ) is True


def test_clearing_and_preserving_positions() -> None:
    tree = _tree_with_positions()
    assert tree_has_manual_positions(tree) is True
    cleared = clear_all_positions(tree)
    assert tree_has_manual_positions(cleared) is False
    # Limpiar un subárbol sin posiciones también es seguro
    assert clear_positions(cleared) == cleared

    updated = update_node(tree, "jefe-procesos", title="NUEVO TÍTULO")
    found = find_node_and_parent("jefe-procesos", updated)
    assert found is not None and found.node.position is not None
    assert found.node.title == "NUEVO TÍTULO"

    moved = set_node_position(tree, "sub-operaciones", 12, 34)
    moved = set_node_position(moved, "enc-turno", 56, 78)
    reparented = reparent_node(moved, "sub-operaciones", "jefe-gestion")
    sub = find_node_and_parent("sub-operaciones", reparented)
    assert sub is not None and sub.node.position is None
    enc = find_node_and_parent("enc-turno", reparented)
    assert enc is not None and enc.node.position is None


def test_validator_parses_only_finite_position_payloads() -> None:
    base = {"id": "root", "title": "Raíz", "type": "line"}
    valid = normalize_tree({**base, "position": {"x": 10, "y": 20.5}})
    assert valid is not None and valid.position is not None
    assert valid.position.x == 10.0 and valid.position.y == 20.5

    invalid_payloads = [
        "no-mapa",
        {"x": True, "y": 1},
        {"x": 1, "y": False},
        {"x": "1", "y": 2},
        {"x": 1, "y": "2"},
        {"x": math.inf, "y": 1},
        {"x": 1, "y": math.nan},
        {"x": 1},
    ]
    for payload in invalid_payloads:
        normalized = normalize_tree({**base, "position": payload})
        assert normalized is not None and normalized.position is None


def test_manual_connector_curves_all_directions_and_formatting() -> None:
    source = SimpleNamespace(x=100.0, y=100.0, width=200.0, height=50.0)

    right = compute_manual_curve(
        source, SimpleNamespace(x=500.0, y=120.0, width=200.0, height=50.0)
    )
    assert (right.start.x, right.start.y) == (200.0, 125.0)
    assert (right.end.x, right.end.y) == (400.0, 145.0)
    assert right.c1.x == 400.0 and right.c2.x == 200.0

    left = compute_manual_curve(
        source, SimpleNamespace(x=-300.0, y=120.0, width=200.0, height=50.0)
    )
    assert (left.start.x, left.end.x) == (0.0, -200.0)
    assert left.c1.x == -200.0 and left.c2.x == 0.0

    down = compute_manual_curve(
        source, SimpleNamespace(x=120.0, y=300.0, width=200.0, height=50.0)
    )
    assert (down.start.x, down.start.y) == (100.0, 150.0)
    assert (down.end.x, down.end.y) == (120.0, 300.0)
    assert down.c1.y == 225.0 and down.c2.y == 225.0

    up = compute_manual_curve(
        source, SimpleNamespace(x=120.0, y=-50.0, width=200.0, height=50.0)
    )
    assert (up.start.x, up.start.y) == (100.0, 100.0)
    assert (up.end.x, up.end.y) == (120.0, 0.0)
    assert up.c1.y == 50.0 and up.c2.y == 50.0

    path = connector_curve_to_path(right)
    assert path.startswith("M 200.00 125.00 C ")
    negative_zero = compute_manual_curve(
        SimpleNamespace(x=0.0, y=0.0, width=100.0, height=40.0),
        SimpleNamespace(x=0.0, y=0.0, width=100.0, height=40.0),
    )
    assert "-0.00" not in connector_curve_to_path(negative_zero)


def test_group_manual_positions_and_rendering() -> None:
    assert group_has_manual_positions(SimpleNamespace(x=1, y=1, width=1, height=1)) is False

    legacy_layout = compute_layout(DEFAULT_ORG_DATA)
    assert group_has_manual_positions(legacy_layout.root) is False

    tree = _tree_with_positions()
    layout = compute_layout(tree)
    assert layout.root.x == pytest.approx(500.0)
    assert layout.root.y == pytest.approx(20.0)
    assert group_has_manual_positions(layout.root) is True
    assert layout.view_box.x <= 0.0

    svg, _ = build_org_chart_svg(tree)
    assert "<path class=\"org-line\"" in svg

    legacy_svg, _ = build_org_chart_svg(DEFAULT_ORG_DATA)
    assert "<path class=\"org-line\"" not in legacy_svg

    staff_tree = OrgNode(
        id="root",
        title="Raíz",
        children=(
            OrgNode(
                id="staff-1",
                title="Asistente",
                type="staff",
                position=NodePosition(x=900, y=40),
            ),
        ),
    )
    staff_svg, _ = build_org_chart_svg(staff_tree)
    assert "<path class=\"org-line\"" in staff_svg
    staff_layout = compute_layout(staff_tree)
    assert group_has_manual_positions(staff_layout.root) is True


def test_manual_exports_svg_pdf_and_pillow_png(monkeypatch: pytest.MonkeyPatch) -> None:
    tree = _tree_with_positions()
    svg_bytes = export_to_svg(tree)
    assert b"<path class=\"org-line\"" in svg_bytes

    pdf_bytes = export_to_pdf(tree, DEFAULT_META)
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 500

    # Forzamos el fallback Pillow aunque resvg_py esté instalado
    import builtins

    real_import = builtins.__import__

    def fake_import(name: str, *args: object, **kwargs: object) -> object:
        if name == "resvg_py":
            raise ImportError("sin resvg")
        return real_import(name, *args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(builtins, "__import__", fake_import)
    png_bytes = export_to_png(tree, scale=1.0)
    assert png_bytes.startswith(b"\x89PNG\r\n\x1a\n")
