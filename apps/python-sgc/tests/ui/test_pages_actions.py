"""Pruebas de acciones de UI, errores de dominio y cargas validadas."""

import json
import logging
from types import SimpleNamespace
from typing import Any

import pytest
from nicegui.testing.user import User

from sgc_orgchart.application.services import WorkspaceServiceContext
from sgc_orgchart.domain import DomainError, ValidationError
from sgc_orgchart.exporters import export_to_excel
from sgc_orgchart.infrastructure.json_io import (
    export_chart_v1_json,
    export_workspace_json,
)
from sgc_orgchart.ui.pages import (
    MAX_JSON_UPLOAD_BYTES,
    _handle_upload,
    _on_svg_node_click,
    _run_refresh,
)


class FakeFile:
    def __init__(self, name: str, chunks: list[bytes], *, fail: bool = False) -> None:
        self.name = name
        self._chunks = chunks
        self._fail = fail

    async def iterate(self, chunk_size: int = 1024) -> Any:
        assert chunk_size > 0
        for chunk in self._chunks:
            yield chunk
        if self._fail:
            raise RuntimeError("lectura interrumpida")


def _event(name: str, chunks: list[bytes], *, fail: bool = False) -> Any:
    return SimpleNamespace(file=FakeFile(name, chunks, fail=fail))


def test_run_refresh_success_and_failure_paths(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    messages: list[tuple[str, str | None]] = []
    monkeypatch.setattr(
        "sgc_orgchart.ui.pages.ui.notify",
        lambda message, type=None: messages.append((str(message), type)),
    )
    refreshed: list[bool] = []
    on_refresh = lambda: refreshed.append(True)  # noqa: E731

    def domain_error() -> None:
        raise ValidationError("dato inválido")

    def unexpected_error() -> None:
        raise RuntimeError("fallo inesperado")

    assert _run_refresh(lambda: "ok", on_refresh) is True
    assert refreshed == [True]

    assert _run_refresh(domain_error, on_refresh) is False
    assert ("dato inválido", "negative") in messages

    with caplog.at_level(logging.ERROR):
        assert _run_refresh(unexpected_error, on_refresh) is False
    assert "Error inesperado ejecutando una acción del editor" in caplog.text
    assert ("Ocurrió un error inesperado. Revisa el registro local.", "negative") in messages

    assert _run_refresh(lambda: False, on_refresh) is False
    assert ("No hay cambios para aplicar.", "info") in messages
    assert len(refreshed) == 1


async def test_upload_rejects_extension_and_oversize(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    service = ui_context.create_service()
    refreshed: list[bool] = []
    on_refresh = lambda: refreshed.append(True)  # noqa: E731

    assert user.client is not None
    with user.client:
        await _handle_upload(_event("datos.csv", [b"a,b"]), service, on_refresh)
        await _handle_upload(
            _event("grande.json", [b"x" * (MAX_JSON_UPLOAD_BYTES + 1)]),
            service,
            on_refresh,
        )
        await _handle_upload(_event("roto.json", [b"{}"], fail=True), service, on_refresh)
        await _handle_upload(_event("invalido.json", [b"no-es-json"]), service, on_refresh)
        await _handle_upload(_event("nulo.json", [b"null"]), service, on_refresh)
    assert refreshed == []


async def test_upload_imports_chart_workspace_and_excel(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    service = ui_context.create_service()
    refreshed: list[bool] = []
    on_refresh = lambda: refreshed.append(True)  # noqa: E731

    chart_json = export_chart_v1_json(
        service.active_chart.orgTree, service.active_chart.docMeta
    ).encode("utf-8")
    workspace_json = export_workspace_json(service.workspace).encode("utf-8")
    loose_json = json.dumps(
        {
            "orgTree": service.active_chart.orgTree.model_dump(),
            "docMeta": service.active_chart.docMeta.model_dump(),
        }
    ).encode("utf-8")
    excel_bytes = export_to_excel(service.active_company, service.active_chart)

    assert user.client is not None
    with user.client:
        await _handle_upload(_event("organigrama.json", [chart_json]), service, on_refresh)
        await _handle_upload(_event("respaldo.json", [workspace_json]), service, on_refresh)
        await _handle_upload(_event("suelto.json", [loose_json]), service, on_refresh)
        await _handle_upload(_event("datos.xlsx", [excel_bytes]), service, on_refresh)
        await _handle_upload(_event("corrupto.xlsx", [b"PK-no-es-zip"]), service, on_refresh)
    assert refreshed == [True, True, True, True]


async def test_svg_node_click_selects_only_string_ids(
    user: User, ui_context: WorkspaceServiceContext
) -> None:
    await user.open("/")
    service = ui_context.create_service()
    refreshed: list[bool] = []
    on_refresh = lambda: refreshed.append(True)  # noqa: E731

    assert user.client is not None
    with user.client:
        _on_svg_node_click(SimpleNamespace(args="asist-op"), service, on_refresh)
        _on_svg_node_click(SimpleNamespace(args={"node": "root"}), service, on_refresh)
    assert service.selected_node_id == "asist-op"
    assert refreshed == [True]


def test_domain_error_is_a_validation_error() -> None:
    assert issubclass(ValidationError, DomainError)
