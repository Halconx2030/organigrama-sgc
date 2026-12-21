"""Pruebas unitarias y de UI del diálogo «Revisar organigrama»."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest
from nicegui.testing import User
from ui_test_helpers import click, click_newest, settle  # type: ignore[import-not-found]

from sgc_orgchart.application.services import (
    OrgChartWorkspaceService,
    WorkspaceServiceContext,
)
from sgc_orgchart.domain import (
    DEFAULT_META,
    DEFAULT_ORG_DATA,
    DocumentMeta,
    OrgNode,
    ValidationIssue,
    find_node_and_parent,
    validate_chart,
)
from sgc_orgchart.ui.views import review as review_module
from sgc_orgchart.ui.views.review import (
    _activate_issue,
    _context_label,
    _issue_text,
    describe_summary,
)

SHARED_DIR = Path(__file__).resolve().parents[4] / "shared" / "schemas"
FIXTURE = json.loads((SHARED_DIR / "validation-fixtures.json").read_text(encoding="utf-8"))
CASES: list[dict[str, Any]] = FIXTURE["cases"]


def _case(name: str) -> tuple[OrgNode, DocumentMeta]:
    for case in CASES:
        if case["name"] == name:
            return (
                OrgNode.model_validate(case["orgTree"]),
                DocumentMeta.model_validate(case["docMeta"]),
            )
    raise AssertionError(f"Caso ausente: {name}")


def _issue_text_for(case_name: str, index: int) -> str:
    tree, meta = _case(case_name)
    report = validate_chart(tree, meta)
    return _issue_text(report.issues[index], tree)


def test_describe_summary_singular_y_plural() -> None:
    clean_tree, clean_meta = _case("clean")
    assert describe_summary(validate_chart(clean_tree, clean_meta)) == (
        "Sin observaciones: el organigrama está listo para exportar."
    )
    tree, meta = _case("tree-quality")
    assert describe_summary(validate_chart(tree, meta)) == (
        "5 observaciones: 1 error y 4 advertencias."
    )
    meta_tree, meta_meta = _case("meta-quality")
    assert describe_summary(validate_chart(meta_tree, meta_meta)) == (
        "4 observaciones: 3 errores y 1 advertencia."
    )
    single = validate_chart(DEFAULT_ORG_DATA, DEFAULT_META.model_copy(update={"versions": ()}))
    assert describe_summary(single) == "1 observación: 0 errores y 1 advertencia."


def test_contexto_y_texto_de_aviso() -> None:
    tree, meta = _case("tree-quality")
    report = validate_chart(tree, meta)
    assert _context_label(report.issues[0], tree) == "Cargo: SIN NOMBRE"
    assert _context_label(report.issues[1], tree) == "Cargo: Área de Gestión"
    meta_tree, meta_meta = _case("meta-quality")
    meta_report = validate_chart(meta_tree, meta_meta)
    assert _context_label(meta_report.issues[0], meta_tree) == "Datos SGC"
    assert _context_label(meta_report.issues[3], meta_tree) == "Control de cambios"
    missing_issue = ValidationIssue(
        code="MISSING_HOLDER",
        severity="warning",
        message="x",
        node_id="no-existe",
    )
    assert _context_label(missing_issue, tree) == "Cargo: SIN NOMBRE"
    assert _issue_text(report.issues[4], tree) == (
        'Advertencia · Vacantes sin cubrir · Cargo: Analista: '
        'El cargo "Analista" tiene 2 vacantes sin cubrir.'
    )


def test_activate_issue_nodo_cierra_selecciona_refresca_y_notifica() -> None:
    service = MagicMock(spec=OrgChartWorkspaceService)
    dlg = MagicMock()
    on_refresh = MagicMock()
    notify = MagicMock()
    node_issue = ValidationIssue(
        code="UNFILLED_VACANCIES",
        severity="warning",
        message="m",
        node_id="root",
    )
    _activate_issue(node_issue, service, on_refresh, dlg, notify)
    dlg.close.assert_called_once_with()
    service.select_node.assert_called_once_with("root")
    on_refresh.assert_called_once_with()
    notify.assert_called_once_with("Cargo seleccionado en el organigrama")


def test_activate_issue_metadato_abre_dialogo_sgc(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    tree, meta = _case("meta-quality")
    issue = validate_chart(tree, meta).issues[0]
    service = MagicMock(spec=OrgChartWorkspaceService)
    dlg = MagicMock()
    on_refresh = MagicMock()
    notify = MagicMock()
    opened: list[tuple[object, object]] = []

    def fake_open_meta(svc: object, refresh: object) -> None:
        opened.append((svc, refresh))

    monkeypatch.setattr(review_module, "_open_meta_dialog", fake_open_meta)
    _activate_issue(issue, service, on_refresh, dlg, notify)
    dlg.close.assert_called_once_with()
    assert opened == [(service, on_refresh)]
    notify.assert_not_called()


def _seed_workspace(context: WorkspaceServiceContext, case_name: str) -> None:
    tree, meta = _case(case_name)
    service = context.create_service()
    service.replace_active_chart(tree, meta)


async def test_ui_dialogo_revisar_estado_limpio(user: User) -> None:
    await user.open("/")
    await settle()
    click(user, "Revisar")
    await settle()
    await user.should_see("Revisar organigrama")
    await user.should_see("Calidad documental")
    await user.should_see("Sin observaciones: el organigrama está listo para exportar.")
    await user.should_see("Todo en orden. No se detectaron avisos documentales.")
    click(user, "Cerrar")
    await settle()


async def test_ui_dialogo_revisar_avisa_y_salta_al_cargo(
    user: User,
    ui_context: WorkspaceServiceContext,
) -> None:
    _seed_workspace(ui_context, "tree-quality")
    await user.open("/")
    await settle()
    click(user, "Revisar")
    await settle()
    await user.should_see("5 observaciones: 1 error y 4 advertencias.")
    await user.should_see(_issue_text_for("tree-quality", 0))
    click_newest(user, _issue_text_for("tree-quality", 0))
    await settle()
    await user.should_see("Cargo seleccionado en el organigrama")
    service = ui_context.create_service()
    node_result = find_node_and_parent("c", service.active_chart.orgTree)
    assert node_result is not None


async def test_ui_dialogo_revisar_aviso_metadatos_abre_datos_sgc(
    user: User,
    ui_context: WorkspaceServiceContext,
) -> None:
    _seed_workspace(ui_context, "meta-quality")
    await user.open("/")
    await settle()
    click(user, "Revisar")
    await settle()
    await user.should_see("4 observaciones: 3 errores y 1 advertencia.")
    click_newest(user, _issue_text_for("meta-quality", 0))
    await settle()
    await user.should_see("Datos del Documento SGC")
    await user.should_see("Historial de Cambios")
