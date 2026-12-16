"""Pruebas de UI P-03: edición de titular, dotación y vacantes en el inspector."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from nicegui import ui
from nicegui.testing.user import User
from ui_test_helpers import click, elements, settle, text_input

from sgc_orgchart.application.services import WorkspaceServiceContext
from sgc_orgchart.domain import DEFAULT_ORG_DATA, ValidationError, find_node_and_parent
from sgc_orgchart.ui.views import inspector as inspector_views


def _number(user: User, label: str) -> ui.number:
    matches = [n for n in elements(user, ui.number) if n.label == label]
    assert matches, f"Input numérico no encontrado: {label}"
    return matches[0]


def test_parse_optional_int_valid_and_invalid() -> None:
    assert inspector_views._parse_optional_int(None, "La dotación") is None
    assert inspector_views._parse_optional_int("", "La dotación") is None
    assert inspector_views._parse_optional_int(3, "La dotación") == 3
    assert inspector_views._parse_optional_int(2.0, "La dotación") == 2
    assert inspector_views._parse_optional_int("4", "La dotación") == 4
    for bad in (True, "abc", "1.5", -1, 2.5, object()):
        with pytest.raises(ValidationError):
            inspector_views._parse_optional_int(bad, "La dotación")


async def test_inspector_staffing_edit_and_live_validation(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    holder = text_input(user, "Titular")
    positions = _number(user, "Dotación")
    vacancies = _number(user, "Vacantes")
    assert user.client is not None

    with user.client:
        holder.value = "María José Muñoz"
        positions.value = 3
        vacancies.value = 1
    await settle()
    click(user, "Aplicar Cambios")
    await settle()

    tree = ui_context.repository.load_workspace().companies[0].charts[0].orgTree
    found = find_node_and_parent("sub-operaciones", tree)
    assert found is not None
    assert found.node.holder == "María José Muñoz"
    assert found.node.positions == 3
    assert found.node.vacancies == 1

    holder = text_input(user, "Titular")
    positions = _number(user, "Dotación")
    vacancies = _number(user, "Vacantes")
    with user.client:
        vacancies.value = 5
    await settle()
    await user.should_see("Las vacantes no pueden superar la dotación.")

    with user.client:
        positions.value = 2
        vacancies.value = 2
    await settle()
    assert not any(
        label.text == "Las vacantes no pueden superar la dotación."
        for label in elements(user, ui.label)
    )

    with user.client:
        positions.value = None
        vacancies.value = 1
    await settle()
    await user.should_see("Las vacantes requieren una dotación definida.")

    # Forzamos un estado inválido y aplicamos: apply_node_edit captura DomainError.
    with user.client:
        positions.value = 1
        vacancies.value = 5
        holder.value = "  "
    click(user, "Aplicar Cambios")
    await settle()
    tree_after = ui_context.repository.load_workspace().companies[0].charts[0].orgTree
    found_after = find_node_and_parent("sub-operaciones", tree_after)
    assert found_after is not None
    assert found_after.node.holder == "María José Muñoz"


async def test_inspector_skips_missing_selected_node(user: User) -> None:
    await user.open("/")
    fake_service = SimpleNamespace(
        selected_node_id="no-existe",
        active_chart=SimpleNamespace(orgTree=DEFAULT_ORG_DATA),
    )
    assert user.client is not None
    with user.client:
        inspector_views._render_inspector_content(
            fake_service,  # type: ignore[arg-type]
            lambda: None,
        )
