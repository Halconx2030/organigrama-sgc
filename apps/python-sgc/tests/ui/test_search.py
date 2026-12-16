"""Pruebas del buscador de cargos (normalización, ruta, centrado y JS)."""

import json
import logging
from types import SimpleNamespace

import pytest

from sgc_orgchart.domain import DEFAULT_ORG_DATA
from sgc_orgchart.ui import search


def test_normalize_search_text_removes_accents_and_case() -> None:
    assert search.normalize_search_text("  GESTIÓN  ") == "gestion"
    assert search.normalize_search_text("gestion") == "gestion"
    assert search.normalize_search_text("Remuneración") == "remuneracion"


def test_search_tree_preorder_path_and_no_query() -> None:
    assert search.search_tree(DEFAULT_ORG_DATA, "") == ()
    assert search.search_tree(DEFAULT_ORG_DATA, "   ") == ()

    matches = search.search_tree(DEFAULT_ORG_DATA, "gestion")
    assert [match.node_id for match in matches] == ["jefe-gestion", "jefe-asistencia"]
    jefe = matches[0]
    assert jefe.title == "JEFE DE GESTIÓN DE PERSONAS"
    assert jefe.path == (
        "GERENTE GENERAL",
        "SUBGERENTE RRHH",
        "JEFE DE GESTIÓN DE PERSONAS",
    )

    accented = search.search_tree(DEFAULT_ORG_DATA, "GESTIÓN")
    assert [match.node_id for match in accented] == ["jefe-gestion", "jefe-asistencia"]
    assert search.search_tree(DEFAULT_ORG_DATA, "inexistente") == ()

    multiple = search.search_tree(DEFAULT_ORG_DATA, "operaciones")
    assert [match.node_id for match in multiple][:2] == ["sub-operaciones", "jefe-operaciones"]


def test_focus_and_scroll_scripts_escape_and_log_errors(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    calls: list[str] = []
    monkeypatch.setattr(search.ui, "run_javascript", lambda script: calls.append(script))
    search.focus_search_input()
    assert "searchInput" in calls[-1]

    search._scroll_and_focus_node('a"b\\c')
    script = calls[-1]
    assert json.dumps('[data-node-id="a\\"b\\\\c"]') in script
    assert "data-inspector" in script
    assert "scrollIntoView" in script

    def boom(script: str) -> None:
        raise RuntimeError("sin navegador")

    monkeypatch.setattr(search.ui, "run_javascript", boom)
    with caplog.at_level(logging.DEBUG):
        search.focus_search_input()
        search._scroll_and_focus_node("root")
    assert "No se pudo enfocar el buscador" in caplog.text
    assert "No se pudo ejecutar el centrado JS del nodo root" in caplog.text


def test_select_search_match_selects_refreshes_and_centers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    selected: list[str] = []
    centered: list[str] = []
    refreshed: list[bool] = []
    service = SimpleNamespace(select_node=lambda node_id: selected.append(node_id))
    monkeypatch.setattr(search, "_scroll_and_focus_node", lambda node_id: centered.append(node_id))
    match = search.SearchMatch(node_id="jefe-gestion", title="JEFE", path=("ROOT", "JEFE"))
    search.select_search_match(service, match, lambda: refreshed.append(True))
    assert selected == ["jefe-gestion"]
    assert refreshed == [True]
    assert centered == ["jefe-gestion"]


def test_shortcut_script_contains_ctrl_f_handler() -> None:
    assert "keydown" in search.SEARCH_SHORTCUT_SCRIPT
    assert "searchInput" in search.SEARCH_SHORTCUT_SCRIPT
    assert "ctrlKey" in search.SEARCH_SHORTCUT_SCRIPT
