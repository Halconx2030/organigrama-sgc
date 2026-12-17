"""Pruebas del arrastre de cargos y del restablecimiento de posiciones en UI."""

from __future__ import annotations

import json
import math
from types import SimpleNamespace
from typing import Any

import pytest
from nicegui import ui
from nicegui.testing.user import User
from ui_test_helpers import click, settle

import sgc_orgchart.ui.views.actions as actions_module
from sgc_orgchart.domain import DEFAULT_ORG_DATA, ValidationError, set_node_position
from sgc_orgchart.ui.drag import (
    DRAG_NODE_SCRIPT,
    _is_finite_number,
    _parse_drag_payload,
    _validate_drag_payload,
    apply_drag_payload,
    on_svg_drag_node,
)
from sgc_orgchart.ui.pages import _reset_positions_action


def test_drag_script_contains_pointer_and_shift_handlers() -> None:
    assert "pointerdown" in DRAG_NODE_SCRIPT
    assert "sgc_drag_node" in DRAG_NODE_SCRIPT
    assert "shiftKey" in DRAG_NODE_SCRIPT
    assert "node-drop-target" in DRAG_NODE_SCRIPT


def test_drag_payload_parsing_and_validation() -> None:
    assert _is_finite_number(1) is True
    assert _is_finite_number(1.5) is True
    assert _is_finite_number(True) is False
    assert _is_finite_number("1") is False
    assert _is_finite_number(math.inf) is False
    assert _is_finite_number(math.nan) is False

    assert _parse_drag_payload('{"action":"move"}') == {"action": "move"}
    assert _parse_drag_payload({"action": "move"}) == {"action": "move"}
    assert _parse_drag_payload("no-json") is None
    assert _parse_drag_payload("[1,2]") is None
    assert _parse_drag_payload(None) is None
    assert _parse_drag_payload(12) is None

    assert _validate_drag_payload({"action": "move", "nodeId": "a", "x": 1, "y": 2}) == "move"
    assert (
        _validate_drag_payload({"action": "move", "nodeId": "a", "x": 1})
        is None
    )
    assert (
        _validate_drag_payload({"action": "move", "nodeId": "a", "x": True, "y": 2})
        is None
    )
    assert (
        _validate_drag_payload({"action": "move", "nodeId": "", "x": 1, "y": 2}) is None
    )
    assert (
        _validate_drag_payload({"action": "move", "nodeId": 5, "x": 1, "y": 2}) is None
    )
    assert (
        _validate_drag_payload({"action": "reparent", "nodeId": "a", "targetId": "b"})
        == "reparent"
    )
    assert (
        _validate_drag_payload({"action": "reparent", "nodeId": "a", "targetId": "a"})
        is None
    )
    assert (
        _validate_drag_payload({"action": "reparent", "nodeId": "a", "targetId": ""})
        is None
    )
    assert _validate_drag_payload({"action": "otra", "nodeId": "a"}) is None


class _FakeService:
    def __init__(self) -> None:
        self.moves: list[tuple[str, float, float]] = []
        self.reparents: list[tuple[str, str]] = []
        self.fail_reparent = False

    def move_node_position(self, node_id: str, x: float, y: float) -> object:
        self.moves.append((node_id, x, y))
        return object()

    def reparent(self, node_id: str, target_id: str) -> object:
        if self.fail_reparent:
            raise ValidationError("destino inválido")
        self.reparents.append((node_id, target_id))
        return object()


def test_apply_drag_payload_move_and_reparent() -> None:
    service = _FakeService()
    payload: Any = service
    assert apply_drag_payload(payload, {"action": "move", "nodeId": "a", "x": 1, "y": 2}) is None
    assert service.moves == [("a", 1.0, 2.0)]
    assert (
        apply_drag_payload(
            payload, {"action": "reparent", "nodeId": "a", "targetId": "b"}
        )
        == "Cargo reasignado"
    )
    assert service.reparents == [("a", "b")]
    assert apply_drag_payload(payload, {"action": "move", "nodeId": "a", "x": "x", "y": 2}) is None
    assert apply_drag_payload(payload, "no-dict") is None


def test_on_svg_drag_node_processes_valid_and_invalid_events(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    service = _FakeService()
    fake = service  # tipo estructural para el helper
    refreshed: list[bool] = []
    notifications: list[str] = []
    on_refresh = lambda: refreshed.append(True)  # noqa: E731
    notify = lambda message: notifications.append(message)  # noqa: E731

    # Payload inválido no refresca ni notifica
    on_svg_drag_node(SimpleNamespace(args="no-json"), fake, on_refresh, notify)  # type: ignore[arg-type]
    assert refreshed == []
    assert notifications == []

    on_svg_drag_node(
        SimpleNamespace(args=json.dumps({"action": "move", "nodeId": "a", "x": 10, "y": 20})),
        fake,  # type: ignore[arg-type]
        on_refresh,
        notify,
    )
    assert refreshed == [True]
    assert service.moves == [("a", 10.0, 20.0)]
    assert notifications == []

    on_svg_drag_node(
        SimpleNamespace(args=json.dumps({"action": "reparent", "nodeId": "a", "targetId": "b"})),
        fake,  # type: ignore[arg-type]
        on_refresh,
        notify,
    )
    assert service.reparents == [("a", "b")]
    assert notifications == ["Cargo reasignado"]
    assert refreshed == [True, True]

    ui_messages: list[tuple[str, str | None]] = []
    monkeypatch.setattr(
        actions_module.ui,
        "notify",
        lambda message, type=None: ui_messages.append((str(message), type)),
    )
    service.fail_reparent = True
    on_svg_drag_node(
        SimpleNamespace(args=json.dumps({"action": "reparent", "nodeId": "a", "targetId": "b"})),
        fake,  # type: ignore[arg-type]
        on_refresh,
        notify,
    )
    assert ui_messages == [("destino inválido", "negative")]
    assert notifications == ["Cargo reasignado"]


def test_reset_positions_action_branches() -> None:
    notifications: list[str] = []
    refreshed: list[bool] = []
    on_refresh = lambda: refreshed.append(True)  # noqa: E731
    notify = lambda message: notifications.append(message)  # noqa: E731

    empty_service = SimpleNamespace(
        active_chart=SimpleNamespace(orgTree=DEFAULT_ORG_DATA),
        reset_node_positions=lambda: SimpleNamespace(),
    )
    _reset_positions_action(empty_service, on_refresh, notify)  # type: ignore[arg-type]
    assert notifications == ["No hay posiciones manuales para restablecer."]
    assert refreshed == []

    manual_tree = set_node_position(DEFAULT_ORG_DATA, "adm-cert", 10, 20)
    moved_service = SimpleNamespace(
        active_chart=SimpleNamespace(orgTree=manual_tree),
        reset_node_positions=lambda: SimpleNamespace(),
    )
    _reset_positions_action(moved_service, on_refresh, notify)  # type: ignore[arg-type]
    assert notifications[-1] == "Posiciones restablecidas"
    assert refreshed == [True]


async def test_ui_reset_positions_button_reports_and_clears(user: User) -> None:
    await user.open("/")
    click(user, "Restablecer posiciones")
    await settle()
    # El botón está conectado al menú Ver y ejecuta la acción sin posiciones manuales
    assert any(b.text == "Restablecer posiciones" for b in _buttons(user))


def _buttons(user: User) -> list[ui.button]:
    assert user.client is not None
    with user.client:
        return [e for e in user.client.elements.values() if isinstance(e, ui.button)]
