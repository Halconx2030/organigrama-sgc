"""Pruebas de la validación documental pura y del fixture compartido."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from sgc_orgchart.domain import (
    DEFAULT_META,
    DEFAULT_ORG_DATA,
    DocumentMeta,
    OrgNode,
    ValidationIssue,
    VersionEntry,
    validate_chart,
)

SHARED_DIR = Path(__file__).resolve().parents[4] / "shared" / "schemas"
FIXTURE = json.loads((SHARED_DIR / "validation-fixtures.json").read_text(encoding="utf-8"))
CASES: list[dict[str, Any]] = FIXTURE["cases"]


def _fixture_case(name: str) -> dict[str, Any]:
    for case in CASES:
        if case["name"] == name:
            return case
    raise AssertionError(f"Caso de fixture ausente: {name}")


def _leaf(node_id: str, title: str, **extra: object) -> OrgNode:
    return OrgNode.model_validate(
        {
            "id": node_id,
            "title": title,
            "style": "primary",
            "type": "line",
            "children": [],
            **extra,
        }
    )


def test_fixture_compartido_con_web() -> None:
    assert CASES
    for case in CASES:
        tree = OrgNode.model_validate(case["orgTree"])
        meta = DocumentMeta.model_validate(case["docMeta"])
        report = validate_chart(tree, meta)
        assert report.to_dict() == case["expected"], case["name"]


def test_default_limpio() -> None:
    report = validate_chart(DEFAULT_ORG_DATA, DEFAULT_META)
    assert report.ok is True
    assert report.error_count == 0
    assert report.warning_count == 0
    assert report.issues == ()


def test_sin_nombre_y_titulos_vacios_no_generan_duplicados() -> None:
    tree = OrgNode(
        id="root",
        title="sin nombre",
        style="primary",
        type="line",
        children=(
            _leaf("a", "   "),
            _leaf("b", "SIN NOMBRE"),
        ),
    )
    report = validate_chart(tree, DEFAULT_META)
    assert report.error_count == 3
    assert [issue.code for issue in report.issues] == [
        "EMPTY_TITLE",
        "EMPTY_TITLE",
        "EMPTY_TITLE",
    ]
    assert [issue.node_id for issue in report.issues] == ["root", "a", "b"]


def test_duplicados_normalizan_tildes_mayusculas_y_espacios() -> None:
    tree = OrgNode(
        id="root",
        title="Gerente   general",
        style="primary",
        type="line",
        children=(
            _leaf("a", "GERENTE GENERAL"),
            _leaf("b", "Gerente general"),
        ),
    )
    report = validate_chart(tree, DEFAULT_META)
    assert report.error_count == 0
    assert report.warning_count == 3
    assert all(issue.code == "DUPLICATE_TITLE" for issue in report.issues)
    assert report.issues[0].message == 'Título duplicado: "GERENTE GENERAL" (3 cargos).'
    assert report.ok is False


def test_dotacion_sin_titular_y_vacantes_singular_plural() -> None:
    tree = OrgNode(
        id="root",
        title="GERENTE",
        style="primary",
        type="line",
        children=(
            _leaf("blank-holder", "Analista", positions=2, holder="   "),
            _leaf("one-vacancy", "Técnico", positions=1, vacancies=1, holder="Luis"),
            _leaf("zero-staff", "Sin dotación", positions=0),
        ),
    )
    report = validate_chart(tree, DEFAULT_META)
    assert [(issue.code, issue.node_id) for issue in report.issues] == [
        ("MISSING_HOLDER", "blank-holder"),
        ("UNFILLED_VACANCIES", "one-vacancy"),
    ]
    assert report.issues[1].message == 'El cargo "Técnico" tiene 1 vacante sin cubrir.'
    assert all(issue.field is None for issue in report.issues)


def test_titulo_vacio_con_dotacion_usa_sin_nombre() -> None:
    tree = OrgNode(
        id="root",
        title="SIN NOMBRE",
        style="primary",
        type="line",
        positions=3,
        vacancies=3,
        children=(),
    )
    report = validate_chart(tree, DEFAULT_META)
    assert [issue.code for issue in report.issues] == [
        "EMPTY_TITLE",
        "MISSING_HOLDER",
        "UNFILLED_VACANCIES",
    ]
    assert report.issues[1].message == (
        'El cargo "SIN NOMBRE" tiene dotación definida sin titular.'
    )
    assert report.issues[2].message == 'El cargo "SIN NOMBRE" tiene 3 vacantes sin cubrir.'


def test_valida_todos_los_metadatos_en_orden_fijo() -> None:
    meta = DocumentMeta(
        logo="   ",
        logoImage="",
        version="",
        date=" ",
        preparedBy="",
        preparedRole="",
        reviewedBy="",
        reviewedRole="",
        approvedBy="",
        approvedRole="",
        versions=(),
    )
    report = validate_chart(DEFAULT_ORG_DATA, meta)
    assert [issue.field for issue in report.issues] == [
        "logo",
        "version",
        "date",
        "preparedBy",
        "preparedRole",
        "reviewedBy",
        "reviewedRole",
        "approvedBy",
        "approvedRole",
        "versions",
    ]
    assert report.error_count == 9
    assert report.warning_count == 1
    assert report.issues[0].message == 'El campo "Logo" está vacío.'
    assert report.issues[-1].code == "MISSING_VERSIONS"


def test_logo_imagen_sustituye_logo_y_fila_incompleta() -> None:
    meta = DEFAULT_META.model_copy(
        update={
            "logo": "",
            "logoImage": "data:image/png;base64,AAAA",
            "versions": (
                VersionEntry(ver="04", desc="Alta", resp="Ana", date="01-03-2026"),
                VersionEntry(ver="03", desc=" ", resp="Luis", date=""),
            ),
        }
    )
    report = validate_chart(DEFAULT_ORG_DATA, meta)
    assert len(report.issues) == 1
    issue = report.issues[0]
    assert issue.code == "INCOMPLETE_VERSION"
    assert issue.message == "La fila 2 del control de cambios está incompleta."
    assert issue.field == "versions"
    assert issue.to_dict() == {
        "code": "INCOMPLETE_VERSION",
        "severity": "warning",
        "message": "La fila 2 del control de cambios está incompleta.",
        "field": "versions",
    }


def test_serializacion_de_issue_sin_node_ni_field() -> None:
    issue = ValidationIssue(
        code="MISSING_VERSIONS",
        severity="warning",
        message="No hay versiones registradas en el control de cambios.",
    )
    assert issue.to_dict() == {
        "code": "MISSING_VERSIONS",
        "severity": "warning",
        "message": "No hay versiones registradas en el control de cambios.",
    }
