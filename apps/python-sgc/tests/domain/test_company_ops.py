"""Pruebas unitarias de gestión Multi-Empresa y migración v1 -> v2."""

import json
from pathlib import Path

import pytest

from sgc_orgchart.domain import (
    CompanyTheme,
    LastEntityError,
    create_chart,
    create_company,
    create_default_workspace,
    delete_chart,
    delete_company,
    duplicate_chart,
    get_active_chart,
    get_active_company,
    migrate_v1_to_workspace,
    rename_chart,
    switch_chart,
    switch_company,
    update_company,
)

GOLDEN_PATH = Path(__file__).resolve().parents[4] / "shared" / "schemas" / "golden-trees.json"
GOLDEN = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


def test_multi_company_lifecycle() -> None:
    ws0 = create_default_workspace()
    assert len(ws0.companies) == 1

    ws1 = create_company(
        ws0,
        name="Industrias Andinas S.A.",
        tax_id="76.123.456-7",
        theme=CompanyTheme(primaryColor="#fde68a", highlightColor="#f59e0b", softColor="#fef3c7"),
    )
    assert len(ws1.companies) == 2
    assert get_active_company(ws1).name == "Industrias Andinas S.A."

    ws2 = update_company(ws1, ws1.activeCompanyId, name="Andinas Corp")
    assert get_active_company(ws2).name == "Andinas Corp"

    ws_sw = switch_company(ws2, ws0.activeCompanyId)
    assert ws_sw.activeCompanyId == ws0.activeCompanyId

    ws_del = delete_company(ws_sw, ws1.activeCompanyId)
    assert len(ws_del.companies) == 1

    with pytest.raises(LastEntityError):
        delete_company(ws_del, ws_del.activeCompanyId)


def test_multi_chart_within_company() -> None:
    ws0 = create_default_workspace()
    ws1 = create_chart(ws0, "Planta Norte")
    assert len(get_active_company(ws1).charts) == 2
    assert get_active_chart(ws1).name == "Planta Norte"

    ws_dup = duplicate_chart(ws1, ws1.activeChartId)
    assert len(get_active_company(ws_dup).charts) == 3

    ws_renamed = rename_chart(ws_dup, ws_dup.activeChartId, "Planta Sur")
    assert get_active_chart(ws_renamed).name == "Planta Sur"

    first_id = get_active_company(ws_renamed).charts[0].chartId
    ws_sw = switch_chart(ws_renamed, first_id)
    assert ws_sw.activeChartId == first_id

    ws_del = delete_chart(ws_sw, first_id)
    assert len(get_active_company(ws_del).charts) == 2


def test_migrate_v1_to_workspace() -> None:
    migrated = migrate_v1_to_workspace(GOLDEN["legacyV1Doc"])
    assert migrated is not None
    assert migrated.schemaVersion == 2
    assert get_active_company(migrated).name == "Empresa Legada S.A."
    assert get_active_chart(migrated).docMeta.preparedBy == "Juan Pérez"
