"""Utilidades compartidas por las pruebas de simulación de la UI NiceGUI."""

import asyncio

from nicegui import ui
from nicegui.testing.user import User
from nicegui.testing.user_interaction import UserInteraction

SETTLE_SECONDS = 0.25


async def settle() -> None:
    await asyncio.sleep(SETTLE_SECONDS)


def elements(user: User, kind: type) -> list:
    assert user.client is not None
    with user.client:
        return [e for e in user.client.elements.values() if isinstance(e, kind)]


def button(user: User, text: str, occurrence: int = 0) -> ui.button:
    matches = [b for b in elements(user, ui.button) if b.text == text]
    assert len(matches) > occurrence, f"Botón no encontrado: {text}"
    return matches[occurrence]


def click(user: User, text: str, occurrence: int = 0) -> None:
    UserInteraction(user, {button(user, text, occurrence)}, text).click()


def click_newest(user: User, text: str) -> None:
    """Hace clic en la instancia más reciente (los diálogos previos quedan ocultos)."""
    matches = [b for b in elements(user, ui.button) if b.text == text]
    assert matches, f"Botón no encontrado: {text}"
    UserInteraction(user, {max(matches, key=lambda b: b.id)}, text).click()


def text_input(user: User, label: str) -> ui.input:
    matches = [i for i in elements(user, ui.input) if i.label == label]
    assert matches, f"Input no encontrado: {label}"
    return matches[0]


def select(user: User, label: str) -> ui.select:
    matches = [s for s in elements(user, ui.select) if s.label == label]
    assert matches, f"Select no encontrado: {label}"
    return matches[0]


def set_select(user: User, label: str, value: str) -> None:
    assert user.client is not None
    with user.client:
        select(user, label).value = value
