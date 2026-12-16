"""Pruebas del punto de entrada CLI/escritorio (ui.main)."""

import importlib.util
import os
import sys
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from nicegui import app as nicegui_app
from nicegui import native, ui
from nicegui.testing.general import nicegui_reset_globals

from sgc_orgchart.config import Settings, get_settings
from sgc_orgchart.ui import main as ui_main


def test_ensure_stdio_restores_missing_streams(monkeypatch: pytest.MonkeyPatch) -> None:
    original_out, original_err = sys.stdout, sys.stderr
    created: list[Any] = []
    try:
        monkeypatch.setattr(sys, "stdout", None)
        monkeypatch.setattr(sys, "stderr", None)
        ui_main._ensure_stdio()
        created = [sys.stdout, sys.stderr]
        assert sys.stdout is not None
        assert sys.stderr is not None
    finally:
        sys.stdout, sys.stderr = original_out, original_err
        for stream in created:
            if stream is not None:
                stream.close()


def test_resolve_settings_default_and_frozen(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.delenv("SGC_DATABASE_URL", raising=False)
    assert ui_main._resolve_settings().database_url == get_settings().database_url

    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "executable", str(tmp_path / "EditorOrganigrama.exe"))
    frozen_settings = ui_main._resolve_settings()
    assert "data/sgc_orgcharts.db" in frozen_settings.database_url
    assert tmp_path.as_posix() in frozen_settings.database_url


def test_setup_app_builds_repository_service_and_routes(tmp_path: Path) -> None:
    settings = Settings(database_url=f"sqlite:///{(tmp_path / 'setup.db').as_posix()}")
    with nicegui_reset_globals():
        repo, service = ui_main._setup_app(settings)
        try:
            assert nicegui_app.state.workspace_repo is repo
            assert nicegui_app.state.workspace_service is service
            assert service.active_chart.orgTree.id == "root"
            paths = {getattr(route, "path", "") for route in nicegui_app.routes}
            assert "/" in paths
            assert len(paths) >= 2
        finally:
            repo.dispose()


def test_main_smoke_test_success(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    db_path = (tmp_path / "smoke.db").as_posix()
    monkeypatch.setenv("SGC_DATABASE_URL", f"sqlite:///{db_path}")
    monkeypatch.setattr(sys, "argv", ["editor", "--smoke-test"])
    real_find_spec = importlib.util.find_spec
    monkeypatch.setattr(
        importlib.util,
        "find_spec",
        lambda name: object() if name == "webview" else real_find_spec(name),
    )

    with nicegui_reset_globals():
        repo = None
        try:
            ui_main.main()
            repo = nicegui_app.state.workspace_repo
        finally:
            if repo is not None:
                repo.dispose()
    assert "SMOKE_OK" in capsys.readouterr().out


def test_main_smoke_test_requires_webview(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    db_path = (tmp_path / "smoke-fail.db").as_posix()
    monkeypatch.setenv("SGC_DATABASE_URL", f"sqlite:///{db_path}")
    monkeypatch.setattr(sys, "argv", ["editor", "--smoke-test"])
    real_find_spec = importlib.util.find_spec
    monkeypatch.setattr(
        importlib.util,
        "find_spec",
        lambda name: None if name == "webview" else real_find_spec(name),
    )

    with nicegui_reset_globals(), pytest.raises(RuntimeError, match="pywebview"):
        try:
            ui_main.main()
        finally:
            repo = getattr(nicegui_app.state, "workspace_repo", None)
            if repo is not None:
                repo.dispose()


def test_main_web_and_native_modes(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict[str, Any]] = []
    monkeypatch.setattr(
        ui_main, "_setup_app", lambda settings: (SimpleNamespace(), SimpleNamespace())
    )
    monkeypatch.setattr(ui, "run", lambda **kwargs: calls.append(kwargs))
    monkeypatch.setattr(native, "find_open_port", lambda: 9123)

    monkeypatch.setattr(sys, "argv", ["editor", "--mode", "web", "--port", "8123", "--no-browser"])
    ui_main.main()
    assert calls[-1]["native"] is False
    assert calls[-1]["port"] == 8123
    assert calls[-1]["show"] is False

    monkeypatch.setattr(sys, "argv", ["editor", "--mode", "native"])
    ui_main.main()
    assert calls[-1]["native"] is True
    assert calls[-1]["port"] == 9123
    assert calls[-1]["show"] is False


def test_main_auto_mode_uses_webview_when_available(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict[str, Any]] = []
    monkeypatch.setattr(
        ui_main, "_setup_app", lambda settings: (SimpleNamespace(), SimpleNamespace())
    )
    monkeypatch.setattr(ui, "run", lambda **kwargs: calls.append(kwargs))
    real_find_spec = importlib.util.find_spec
    monkeypatch.setattr(
        importlib.util,
        "find_spec",
        lambda name: object() if name == "webview" else real_find_spec(name),
    )
    monkeypatch.setattr(
        native, "find_open_port", lambda: (_ for _ in ()).throw(AssertionError("no usar"))
    )
    monkeypatch.setattr(sys, "argv", ["editor", "--port", "8321"])
    ui_main.main()
    assert calls[-1]["native"] is True
    assert calls[-1]["show"] is False
    assert os.environ.get("NICEGUI_USER_SIMULATION") is None
