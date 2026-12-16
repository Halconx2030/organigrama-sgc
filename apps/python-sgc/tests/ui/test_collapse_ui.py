"""Pruebas de simulación de usuario para colapsar/expandir ramas en la página."""

from __future__ import annotations

from types import SimpleNamespace

from nicegui import ui
from nicegui.testing.user import User
from ui_test_helpers import click, elements, settle

from sgc_orgchart.ui.views.inspector import _on_svg_toggle_collapse


def _preview_html(user: User) -> str:
    pages = [el for el in elements(user, ui.html) if "orgSvg" in str(el.content)]
    assert pages, "No se encontró la previsualización A4"
    return str(pages[0].content)


async def test_collapse_menu_buttons_toggle_preview_and_expand_back(user: User) -> None:
    await user.open("/")
    initial = _preview_html(user)
    assert "node-collapsed" not in initial
    assert "Colapsar rama" in {b.text for b in elements(user, ui.button)}

    click(user, "Colapsar todo")
    await settle()
    collapsed = _preview_html(user)
    assert "node-collapsed" in collapsed
    assert "org-collapse-marker" in collapsed
    assert "descendientes ocultos" in collapsed

    click(user, "Expandir todo")
    await settle()
    expanded = _preview_html(user)
    assert "node-collapsed" not in expanded
    assert "org-collapse-marker" not in expanded


async def test_toggle_collapse_button_keeps_selected_node_visible(user: User) -> None:
    await user.open("/")
    click(user, "Colapsar rama")
    await settle()
    collapsed = _preview_html(user)
    assert "node-collapsed" in collapsed
    assert "org-collapse-marker" in collapsed

    click(user, "Colapsar rama")
    await settle()
    expanded = _preview_html(user)
    assert "node-collapsed" not in expanded


def test_svg_toggle_collapse_event_parser() -> None:
    toggled: list[str] = []
    _on_svg_toggle_collapse(SimpleNamespace(args="nodo-1"), toggled.append)
    _on_svg_toggle_collapse(SimpleNamespace(args={"node": "nodo-2"}), toggled.append)
    _on_svg_toggle_collapse(SimpleNamespace(args=""), toggled.append)
    assert toggled == ["nodo-1"]
