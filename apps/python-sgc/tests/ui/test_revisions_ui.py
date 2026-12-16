"""Pruebas de simulación del modal Comparar versiones y restauración."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from nicegui.testing.user import User
from ui_test_helpers import click, click_newest, set_select, settle

from sgc_orgchart.application.services import (
    OrgChartWorkspaceService,
    WorkspaceServiceContext,
)
from sgc_orgchart.domain import normalize_tree

DIFF_FIXTURE_PATH = (
    Path(__file__).resolve().parents[4] / "shared" / "schemas" / "diff-fixtures.json"
)


async def test_revisions_dialog_compares_changes_and_restores_version(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    fixture = json.loads(DIFF_FIXTURE_PATH.read_text(encoding="utf-8"))
    before = normalize_tree(fixture["before"])
    after = normalize_tree(fixture["after"])
    assert before is not None and after is not None

    seed = ui_context.create_service()
    meta = seed.active_chart.docMeta
    seed.replace_active_chart(before, meta)
    seed.replace_active_chart(after, meta)
    company_id = seed.active_company.companyId
    chart_id = seed.active_chart.chartId
    revisions = seed.list_chart_revisions(company_id, chart_id)
    base_revision = next(
        revision
        for revision in revisions
        if revision.orgTree is not None and revision.orgTree.id == before.id
    )

    await user.open("/")
    click(user, "Comparar versiones")
    await settle()
    await user.should_see("Comparar versiones")
    await user.should_see("Sin cambios estructurales entre la versión base y la actual.")

    # Valor inexistente: el bloque de diff tolera el selector sin coincidencia.
    set_select(user, "Versión base", "999999")
    await settle()
    click(user, "Restaurar esta versión")
    await settle()
    await user.should_see("Comparar versiones")

    set_select(user, "Versión base", str(base_revision.revisionId))
    await settle()
    await user.should_see("Añadidos: CARGO NUEVO")
    await user.should_see("Eliminados: EQUIPO B1, CARGO ELIMINADO")
    await user.should_see("Movidos: mover (b → a)")
    await user.should_see("Modificados: r (title), a (title, positions, vacancies)")

    revisions_before = len(ui_context.create_service().list_chart_revisions(company_id, chart_id))
    click(user, "Restaurar esta versión")
    await user.should_see("Restaurar versión")
    click_newest(user, "Confirmar")
    await settle()
    await user.should_see("Versión restaurada")

    reloaded = ui_context.create_service()
    assert reloaded.active_chart.orgTree.title == "GERENTE GENERAL"
    assert reloaded.active_chart.orgTree.children[0].title == "ÁREA A"
    revisions_after = reloaded.list_chart_revisions(company_id, chart_id)
    assert len(revisions_after) == revisions_before + 1


async def test_revisions_dialog_empty_state(user: User, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        OrgChartWorkspaceService,
        "list_chart_revisions",
        lambda self, company_id, chart_id: (),
    )
    await user.open("/")
    click(user, "Comparar versiones")
    await settle()
    await user.should_see("Aún no hay versiones con contenido guardado para comparar.")
    click(user, "Cerrar")
    await settle()
    await user.should_see("Gestor de Organigrama SGC (Python)")
