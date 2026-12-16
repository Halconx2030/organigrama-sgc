"""Pruebas de P-03: titular, dotación y vacantes en dominio, validadores y Excel."""

from __future__ import annotations

import json

import pytest
from pydantic import ValidationError as PydanticValidationError

from sgc_orgchart.domain import (
    DEFAULT_ORG_DATA,
    EntityNotFoundError,
    OrgNode,
    RootNodeError,
    ValidationError,
    create_default_workspace,
    find_node_and_parent,
    get_active_chart,
    get_active_company,
    normalize_tree,
    update_node,
)
from sgc_orgchart.exporters import export_to_excel, import_chart_from_excel
from sgc_orgchart.infrastructure.json_io import export_chart_v1_json


def test_org_node_staffing_validation() -> None:
    node = OrgNode(id="ok", title="JEFE", holder="Ana", positions=2, vacancies=0)
    assert node.vacancies == 0

    with pytest.raises(PydanticValidationError):
        OrgNode(id="long", title="JEFE", holder="x" * 121)
    with pytest.raises(PydanticValidationError):
        OrgNode(id="no-pos", title="JEFE", vacancies=1)
    with pytest.raises(PydanticValidationError):
        OrgNode(id="gt", title="JEFE", positions=1, vacancies=2)
    with pytest.raises(PydanticValidationError):
        OrgNode(id="neg", title="JEFE", positions=-1)


def test_normalize_tree_sanitizes_staffing_fields() -> None:
    tree = normalize_tree(
        {
            "id": "r",
            "title": "Raíz",
            "holder": "  María José Muñoz  ",
            "positions": 3,
            "vacancies": 1,
        }
    )
    assert tree is not None
    assert tree.holder == "María José Muñoz"
    assert tree.positions == 3
    assert tree.vacancies == 1

    clamped = normalize_tree({"title": "X", "positions": 2, "vacancies": 5})
    assert clamped is not None
    assert clamped.positions == 2
    assert clamped.vacancies == 2

    from_strings = normalize_tree(
        {"title": "X", "holder": "x" * 130, "positions": "03", "vacancies": "1"}
    )
    assert from_strings is not None
    assert from_strings.holder == "x" * 120
    assert from_strings.positions == 3
    assert from_strings.vacancies == 1

    floats = normalize_tree({"title": "X", "positions": 2.0, "vacancies": 2.5})
    assert floats is not None
    assert floats.positions == 2
    assert floats.vacancies is None

    invalid = normalize_tree(
        {"title": "X", "holder": 123, "positions": -1, "vacancies": True}
    )
    assert invalid is not None
    assert invalid.holder is None
    assert invalid.positions is None
    assert invalid.vacancies is None

    bools = normalize_tree({"title": "X", "positions": True, "vacancies": "abc"})
    assert bools is not None
    assert bools.positions is None
    assert bools.vacancies is None

    non_integral = normalize_tree({"title": "X", "positions": 1.5, "vacancies": "2"})
    assert non_integral is not None
    assert non_integral.positions is None
    assert non_integral.vacancies is None


def test_update_node_sets_preserves_and_clears_staffing() -> None:
    updated = update_node(
        DEFAULT_ORG_DATA,
        "asist-com",
        holder="  Ana Pérez  ",
        positions=3,
        vacancies=1,
    )
    found = find_node_and_parent("asist-com", updated)
    assert found is not None
    assert found.node.holder == "Ana Pérez"
    assert found.node.positions == 3
    assert found.node.vacancies == 1

    renamed = update_node(updated, "asist-com", title="NUEVO CARGO")
    preserved = find_node_and_parent("asist-com", renamed)
    assert preserved is not None
    assert preserved.node.holder == "Ana Pérez"
    assert preserved.node.positions == 3
    assert preserved.node.vacancies == 1

    cleared = update_node(updated, "asist-com", holder=None, positions=None, vacancies=None)
    cleared_node = find_node_and_parent("asist-com", cleared)
    assert cleared_node is not None
    assert cleared_node.node.holder is None
    assert cleared_node.node.positions is None
    assert cleared_node.node.vacancies is None

    blank = update_node(updated, "asist-com", holder="   ")
    blank_node = find_node_and_parent("asist-com", blank)
    assert blank_node is not None
    assert blank_node.node.holder is None


def test_update_node_rejects_invalid_staffing() -> None:
    with pytest.raises(ValidationError, match="120 caracteres"):
        update_node(DEFAULT_ORG_DATA, "asist-com", holder="x" * 121)
    with pytest.raises(ValidationError, match="entero mayor o igual a 0"):
        update_node(DEFAULT_ORG_DATA, "asist-com", positions=-1)
    with pytest.raises(ValidationError, match="entero mayor o igual a 0"):
        update_node(DEFAULT_ORG_DATA, "asist-com", vacancies=True)
    with pytest.raises(ValidationError, match="requieren una dotación"):
        update_node(DEFAULT_ORG_DATA, "asist-com", vacancies=1)
    with pytest.raises(ValidationError, match="superar la dotación"):
        update_node(DEFAULT_ORG_DATA, "asist-com", positions=1, vacancies=2)

    positioned = update_node(DEFAULT_ORG_DATA, "asist-com", positions=2, vacancies=1)
    with pytest.raises(ValidationError, match="requieren una dotación"):
        update_node(positioned, "asist-com", positions=None)


def test_update_node_not_found_and_root_staff() -> None:
    with pytest.raises(EntityNotFoundError):
        update_node(DEFAULT_ORG_DATA, "no-existe", title="X")
    with pytest.raises(RootNodeError):
        update_node(DEFAULT_ORG_DATA, "root", relation_type="staff")


def test_excel_round_trip_staffing_and_legacy_columns() -> None:
    ws = create_default_workspace()
    company = get_active_company(ws)
    chart = get_active_chart(ws)
    tree = normalize_tree(
        {
            "id": "root",
            "title": "GERENTE GENERAL",
            "holder": "María José Muñoz",
            "positions": 2,
            "vacancies": 1,
            "children": [
                {
                    "id": "staff",
                    "title": "ANALISTA",
                    "type": "staff",
                    "positions": 2,
                    "vacancies": 2,
                }
            ],
        }
    )
    assert tree is not None

    from io import BytesIO

    from openpyxl import Workbook, load_workbook

    xlsx = export_to_excel(company, chart.model_copy(update={"orgTree": tree}))
    sheet = load_workbook(BytesIO(xlsx))["Cargos"]
    headers = [cell.value for cell in sheet[1]]
    assert headers[-3:] == ["holder", "positions", "vacancies"]
    imported = import_chart_from_excel(xlsx)
    assert imported is not None
    imported_tree, _meta = imported
    assert imported_tree.holder == "María José Muñoz"
    assert imported_tree.positions == 2
    assert imported_tree.vacancies == 1
    staff = imported_tree.children[0]
    assert staff.positions == 2
    assert staff.vacancies == 2

    # Libro legado de 6 columnas sin holder/positions/vacancies.
    legacy_wb = Workbook()
    legacy_ws = legacy_wb.active
    assert legacy_ws is not None
    legacy_ws.title = "Cargos"
    legacy_ws.append(["id", "parent_id", "title", "type", "style", "level"])
    legacy_ws.append(["root", "", "GERENTE GENERAL", "line", "primary", 0])
    legacy_ws.append(["hijo", "root", "JEFE DE ÁREA", "line", "soft", 1])
    legacy_buf = BytesIO()
    legacy_wb.save(legacy_buf)
    legacy_imported = import_chart_from_excel(legacy_buf.getvalue())
    assert legacy_imported is not None
    legacy_tree, _legacy_meta = legacy_imported
    assert legacy_tree.children[0].title == "JEFE DE ÁREA"
    assert legacy_tree.children[0].holder is None


def test_chart_v1_json_omits_unset_staffing_keys() -> None:
    meta = create_default_workspace().companies[0].charts[0].docMeta
    data = json.loads(export_chart_v1_json(DEFAULT_ORG_DATA, meta))
    assert "holder" not in data["orgTree"]
    assert "positions" not in data["orgTree"]
    assert "vacancies" not in data["orgTree"]
