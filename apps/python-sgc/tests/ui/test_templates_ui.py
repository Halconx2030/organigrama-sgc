"""Pruebas de simulación UI para plantillas y duplicación de organigramas/empresas."""

from __future__ import annotations

from nicegui import ui
from nicegui.testing.user import User
from ui_test_helpers import click, click_newest, elements, settle

from sgc_orgchart.application.services import WorkspaceServiceContext


def _latest_input(user: User, label: str) -> ui.input:
    matches = [i for i in elements(user, ui.input) if i.label == label]
    assert matches, f"Input no encontrado: {label}"
    return max(matches, key=lambda item: item.id)


def _latest_select(user: User, label: str, value: str) -> None:
    matches = [s for s in elements(user, ui.select) if s.label == label]
    assert matches, f"Select no encontrado: {label}"
    max(matches, key=lambda item: item.id).value = value


async def test_new_chart_dialog_creates_from_template_and_empty(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    click(user, "+")
    await user.should_see("Nuevo organigrama")
    _latest_select(user, "Plantilla", "manufactura")
    await settle()
    assert user.client is not None
    with user.client:
        _latest_input(user, "Nombre del organigrama").value = "Planta Manufactura"
    click_newest(user, "Crear organigrama")
    await settle()

    workspace = ui_context.repository.load_workspace()
    charts = workspace.companies[0].charts
    assert len(charts) == 2
    created = next(ch for ch in charts if ch.chartId == workspace.activeChartId)
    assert created.name == "Planta Manufactura"
    assert created.orgTree.title == "GERENTE GENERAL"
    assert created.orgTree.holder == "María José Muñoz"
    assert created.orgTree.id != "man-root"

    click(user, "+")
    await user.should_see("Nuevo organigrama")
    with user.client:
        _latest_input(user, "Nombre del organigrama").value = "Organigrama Vacío"
    click_newest(user, "Crear organigrama")
    await settle()
    workspace = ui_context.repository.load_workspace()
    charts = workspace.companies[0].charts
    assert len(charts) == 3
    created = next(ch for ch in charts if ch.chartId == workspace.activeChartId)
    assert created.name == "Organigrama Vacío"


async def test_duplicate_chart_and_company_buttons(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    initial = ui_context.repository.load_workspace()
    original_chart = initial.companies[0].charts[0]

    click(user, "Duplicar", occurrence=0)
    await settle()
    workspace = ui_context.repository.load_workspace()
    charts = workspace.companies[0].charts
    assert len(charts) == 2
    copied = next(ch for ch in charts if ch.chartId == workspace.activeChartId)
    assert copied.name == f"Copia de {original_chart.name}"
    assert copied.orgTree.id != original_chart.orgTree.id

    click(user, "Empresas")
    await user.should_see("Gestión Multi-Empresa")
    click_newest(user, "Duplicar")
    await settle()
    duplicated = ui_context.repository.load_workspace()
    assert len(duplicated.companies) == 2
    active = next(c for c in duplicated.companies if c.companyId == duplicated.activeCompanyId)
    assert active.name == f"Copia de {initial.companies[0].name}"
    assert active.companyId != initial.companies[0].companyId
    assert active.charts[0].orgTree.id != original_chart.orgTree.id
