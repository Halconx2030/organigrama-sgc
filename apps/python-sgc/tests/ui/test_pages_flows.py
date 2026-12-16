"""Simulación de usuario para empresas, organigramas y exportaciones."""

from nicegui import ui
from nicegui.testing.user import User
from ui_test_helpers import (
    click,
    click_newest,
    elements,
    settle,
    text_input,
)

from sgc_orgchart.application.services import WorkspaceServiceContext


def _chart_select(user: User) -> ui.select:
    candidates = [s for s in elements(user, ui.select) if s.label is None]
    for select in candidates:
        options = select.options if isinstance(select.options, dict) else {}
        if any(str(key).startswith("chart-") for key in options):
            return select
    raise AssertionError("No se encontró el selector de organigramas")


def _company_select(user: User) -> ui.select:
    candidates = [s for s in elements(user, ui.select) if s.label is None]
    for select in candidates:
        options = select.options if isinstance(select.options, dict) else {}
        if any(str(key).startswith("company-") for key in options):
            return select
    raise AssertionError("No se encontró el selector de empresas")


async def test_company_lifecycle_and_activation(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    click(user, "Empresas")
    await user.should_see("Gestión Multi-Empresa")

    assert user.client is not None
    with user.client:
        text_input(user, "Razón Social").value = "Empresa Dos"
        text_input(user, "ID Fiscal / RUT").value = "76.543.210-K"
    click(user, "+ Crear y Activar Empresa")
    await settle()

    workspace = ui_context.repository.load_workspace()
    assert len(workspace.companies) == 2
    created = next(company for company in workspace.companies if company.name == "Empresa Dos")
    assert created.taxId == "76.543.210-K"
    assert workspace.activeCompanyId == created.companyId

    click(user, "Empresas")
    await user.should_see("Empresas Registradas")
    click_newest(user, "Activar")
    await settle()
    assert ui_context.repository.load_workspace().activeCompanyId == "company-default"

    click(user, "Empresas")
    await user.should_see("Empresas Registradas")
    click_newest(user, "Eliminar")
    await settle()
    assert len(ui_context.repository.load_workspace().companies) == 1


async def test_chart_rename_create_and_delete(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    click(user, "Renombrar")
    await user.should_see("Renombrar Organigrama")
    assert user.client is not None
    with user.client:
        text_input(user, "Nombre del Organigrama").value = "Organigrama Planta Sur"
    click(user, "Guardar Nombre")
    await settle()
    chart = ui_context.repository.load_workspace().companies[0].charts[0]
    assert chart.name == "Organigrama Planta Sur"

    click(user, "+", occurrence=0)
    await user.should_see("Nuevo organigrama")
    click_newest(user, "Crear organigrama")
    await settle()
    assert len(ui_context.repository.load_workspace().companies[0].charts) == 2

    click(user, "Borrar")
    await user.should_see("Eliminar organigrama")
    click_newest(user, "Confirmar")
    await settle()
    assert len(ui_context.repository.load_workspace().companies[0].charts) == 1


async def test_context_selectors_switch_company_and_chart(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    click(user, "+", occurrence=0)
    await user.should_see("Nuevo organigrama")
    click_newest(user, "Crear organigrama")
    await settle()
    workspace = ui_context.repository.load_workspace()
    first, second = workspace.companies[0].charts

    assert user.client is not None
    with user.client:
        _chart_select(user).value = first.chartId
    await settle()
    assert ui_context.repository.load_workspace().activeChartId == first.chartId

    click(user, "Empresas")
    await user.should_see("Gestión Multi-Empresa")
    with user.client:
        text_input(user, "Razón Social").value = "Otra Empresa"
    click(user, "+ Crear y Activar Empresa")
    await settle()

    with user.client:
        _company_select(user).value = "company-default"
    await settle()
    active = ui_context.repository.load_workspace()
    assert active.activeCompanyId == "company-default"
    default_company = next(c for c in active.companies if c.companyId == "company-default")
    assert active.activeChartId in {chart.chartId for chart in default_company.charts}
    assert second.chartId != first.chartId


async def test_export_buttons_produce_downloads(user: User) -> None:
    await user.open("/")

    click(user, "SVG")
    svg_response = await user.download.next()
    assert b"<svg" in svg_response.content

    click(user, "PNG")
    png_response = await user.download.next()
    assert png_response.content.startswith(b"\x89PNG")

    click(user, "Excel")
    excel_response = await user.download.next()
    assert excel_response.content.startswith(b"PK")

    click(user, "Exportar PDF")
    pdf_response = await user.download.next()
    assert pdf_response.content.startswith(b"%PDF")

    click(user, "Guardar JSON")
    json_response = await user.download.next()
    assert b'"schemaVersion": 1' in json_response.content

    click(user, "Respaldo Multi")
    backup_response = await user.download.next()
    assert b'"schemaVersion": 2' in backup_response.content
