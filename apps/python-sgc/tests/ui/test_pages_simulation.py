"""Pruebas de simulación de usuario sobre la página NiceGUI principal."""

from nicegui import ui
from nicegui.testing.user import User
from ui_test_helpers import (
    click,
    click_newest,
    elements,
    select,
    set_select,
    settle,
    text_input,
)

from sgc_orgchart.application.services import WorkspaceServiceContext


def _workspace_json(context: WorkspaceServiceContext) -> str:
    return context.repository.load_workspace().model_dump_json()


async def test_page_renders_header_inspector_and_preview(user: User) -> None:
    await user.open("/")
    await user.should_see("Gestor de Organigrama SGC (Python)")
    await user.should_see("INSPECTOR DE CARGO / ÁREA")
    await user.should_see("Nombre del Cargo / Área")
    await user.should_see("Exportar PDF")
    await user.should_see("SUB GERENTE DE OPERACIONES")


async def test_inspector_edits_adds_moves_and_deletes(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")

    textarea = elements(user, ui.textarea)[0]
    assert user.client is not None
    with user.client:
        textarea.value = "SUBGERENTE DE OPERACIONES EDITADO"
    click(user, "Aplicar Cambios")
    await user.should_see("SUBGERENTE DE OPERACIONES EDITADO")
    assert "EDITADO" in _workspace_json(ui_context)

    set_select(user, "Estilo de Tarjeta", "soft")
    click(user, "Aplicar Cambios")

    click(user, "+ Nueva Área / Subordinado")
    await settle()
    click(user, "+ Cargo Staff Lateral")
    await settle()

    click(user, "Deshacer")
    click(user, "Rehacer")

    click(user, "Der/Bajar →")
    click(user, "← Izq/Subir")

    set_select(user, "Seleccionar Cargo", "adm-cert")
    await settle()
    await user.should_see("ADMINISTRATIVO CERTIFICACIÓN")
    set_select(user, "Relación Jerárquica", "staff")
    await settle()
    await user.should_see("Staff Lateral")

    click(user, "Eliminar Cargo y Rama")
    await user.should_see("Eliminar cargo")
    click_newest(user, "Confirmar")
    await settle()
    await user.should_see("INSPECTOR DE CARGO / ÁREA")

    click(user, "Restaurar Base")
    await user.should_see("Restaurar estructura base")
    click_newest(user, "Confirmar")
    await settle()
    await user.should_see("SUB GERENTE DE OPERACIONES")


async def test_inspector_for_staff_node_hides_hierarchy_actions(user: User) -> None:
    await user.open("/")
    set_select(user, "Seleccionar Cargo", "asist-op")
    await settle()
    await user.should_see("ASISTENTE OPERACIONES")
    clickable = {b.text for b in elements(user, ui.button)}
    assert "+ Nueva Área / Subordinado" not in clickable
    assert "+ Cargo Staff Lateral" not in clickable
    parent_choices = select(user, "Reporta a (Superior)").options
    assert "asist-op" not in (parent_choices or {})


async def test_zoom_controls_adjust_scale(user: User) -> None:
    await user.open("/")
    click(user, "+", occurrence=1)
    await user.should_see("95%")
    click(user, "-")
    await user.should_see("85%")
    click(user, "Ajustar")
    await user.should_see("85%")


async def test_meta_dialog_updates_document(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    click(user, "Datos SGC")
    await user.should_see("Datos del Documento SGC")

    click(user, "+ Agregar Registro")
    assert user.client is not None
    with user.client:
        text_input(user, "Versión").value = "07"
    click(user, "Guardar")
    await settle()

    meta = _workspace_json(ui_context)
    assert '"version":"07"' in meta
    assert meta.count('"desc"') >= 2
