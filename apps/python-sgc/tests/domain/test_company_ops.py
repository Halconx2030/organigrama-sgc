"""Pruebas unitarias de gestión Multi-Empresa y migración v1 -> v2."""

import json
from pathlib import Path

import pytest

from sgc_orgchart.domain import (
    CompanyTheme,
    EntityNotFoundError,
    LastEntityError,
    ValidationError,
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


def test_company_and_chart_edge_cases() -> None:
    ws0 = create_default_workspace()

    # Fallbacks cuando los IDs activos no existen en el workspace
    invalid_ws = ws0.model_copy(
        update={"activeCompanyId": "no-existe", "activeChartId": "tampoco"}
    )
    assert get_active_company(invalid_ws).companyId == ws0.activeCompanyId
    assert get_active_chart(invalid_ws).chartId == ws0.activeChartId

    # Eliminar/actualizar empresa inexistente
    ws_extra = create_company(ws0, name="Extra")
    with pytest.raises(EntityNotFoundError):
        delete_company(ws_extra, "empresa-fantasma")
    with pytest.raises(EntityNotFoundError):
        update_company(ws_extra, "empresa-fantasma")

    # Cambiar a empresa inexistente
    with pytest.raises(EntityNotFoundError):
        switch_company(ws0, "empresa-fantasma")

    # Cambiar/duplicar/renombrar/eliminar organigrama con errores
    with pytest.raises(EntityNotFoundError):
        switch_chart(ws0, "chart-fantasma")
    with pytest.raises(EntityNotFoundError):
        duplicate_chart(ws0, "chart-fantasma")
    with pytest.raises(ValidationError):
        rename_chart(ws0, ws0.activeChartId, "   ")
    with pytest.raises(EntityNotFoundError):
        rename_chart(ws0, "chart-fantasma", "Nombre")
    with pytest.raises(LastEntityError):
        delete_chart(ws0, ws0.activeChartId)

    ws_two = create_chart(ws0, "Segundo")
    with pytest.raises(EntityNotFoundError):
        delete_chart(ws_two, "chart-fantasma")

    # Eliminar empresa activa reasigna a la primera restante
    active_extra = create_company(ws0, name="Activa Extra")
    ws_after = delete_company(active_extra, active_extra.activeCompanyId)
    assert ws_after.activeCompanyId == ws0.activeCompanyId


def test_update_company_all_fields_and_theme() -> None:
    ws0 = create_default_workspace()
    updated = update_company(
        ws0,
        ws0.activeCompanyId,
        name="  Nueva Razón  ",
        tax_id=" 76.000.111-2 ",
        default_logo_text="  Logo Texto ",
        default_logo_image="data:image/png;base64,AAAA",
        theme=CompanyTheme(
            primaryColor="#112233", highlightColor="#445566", softColor="#778899"
        ),
    )
    company = get_active_company(updated)
    assert company.name == "Nueva Razón"
    assert company.taxId == "76.000.111-2"
    assert company.defaultLogoText == "Logo Texto"
    assert company.defaultLogoImage == "data:image/png;base64,AAAA"
    assert company.theme.primaryColor == "#112233"

    # Campos omitidos conservan su valor previo
    same = update_company(updated, updated.activeCompanyId, name="   ")
    assert get_active_company(same).name == "Nueva Razón"


def test_migrate_v1_invalid_payloads() -> None:
    assert migrate_v1_to_workspace("no-es-mapping") is None
    assert migrate_v1_to_workspace([1, 2, 3]) is None
    assert migrate_v1_to_workspace({"orgTree": {"title": 123}}) is None
    assert migrate_v1_to_workspace({}) is None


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
