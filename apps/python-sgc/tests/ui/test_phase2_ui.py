"""Pruebas de Fase 2: menús, estado de guardado, onboarding, buscador y accesibilidad."""

import logging
from types import SimpleNamespace

import pytest
from nicegui import ui
from nicegui.testing.user import User
from ui_test_helpers import click, elements, settle, text_input

from sgc_orgchart.application.services import WorkspaceServiceContext
from sgc_orgchart.ui.views import header


def test_header_save_status_and_menu_helpers(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    assert header.save_status_text("saved") == "Guardado ✓"
    assert header.save_status_text("saving") == "Guardando…"
    assert header.save_status_text("error") == "Error al guardar"
    assert header.save_status_text("desconocido") == "Error al guardar"

    class FakeLabel:
        def __init__(self) -> None:
            self.text = ""
            self.updates = 0

        def update(self) -> None:
            self.updates += 1

    label = FakeLabel()
    service = SimpleNamespace(save_status="saving")
    header._update_save_status(label, service)  # type: ignore[arg-type]
    assert label.text == "Guardando…"
    assert label.updates == 1

    closed: list[bool] = []
    ran: list[bool] = []
    fake_menu = SimpleNamespace(close=lambda: closed.append(True))
    handler = header._menu_action(fake_menu, lambda: ran.append(True))  # type: ignore[arg-type]
    handler()
    assert closed == [True]
    assert ran == [True]

    scripts: list[str] = []
    monkeypatch.setattr(header.ui, "run_javascript", lambda script: scripts.append(script))
    header._trigger_import_dialog()
    assert "data-import-upload" in scripts[-1]

    def boom(script: str) -> None:
        raise RuntimeError("sin navegador")

    monkeypatch.setattr(header.ui, "run_javascript", boom)
    with caplog.at_level(logging.DEBUG):
        header._trigger_import_dialog()
    assert "No se pudo abrir el selector de importación" in caplog.text


async def test_page_shows_phase2_controls_and_dismisses_onboarding(user: User) -> None:
    await user.open("/")
    await user.should_see("Guardado ✓")
    await user.should_see("El organigrama ocupa 1 página A4")
    await user.should_see("Primeros pasos")
    await user.should_see("Buscar cargo")
    await user.should_see("Arrastra para reordenar")

    click(user, "Descartar")
    await settle()
    assert [b for b in elements(user, ui.button) if b.text == "Descartar"] == []


async def test_search_box_lists_matches_and_empty_state(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    search_input = text_input(user, "Buscar cargo")
    assert user.client is not None

    with user.client:
        search_input.value = "zzz"
    await settle()
    await user.should_see("Sin coincidencias")

    with user.client:
        search_input.value = "gesti"
    await settle()
    assert any(b.text == "JEFE DE GESTIÓN DE PERSONAS" for b in elements(user, ui.button))

    with user.client:
        search_input.value = ""
    await settle()
    assert not any(b.text == "Sin coincidencias" for b in elements(user, ui.label))
