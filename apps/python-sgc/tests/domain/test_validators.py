"""Pruebas unitarias de validadores de dominio SGC."""

import json
from pathlib import Path

from sgc_orgchart.domain import (
    DEFAULT_COMPANY_THEME,
    DEFAULT_META,
    DEFAULT_ORG_DATA,
    is_valid_hex_color,
    normalize_meta,
    normalize_theme,
    normalize_tree,
)

GOLDEN_PATH = Path(__file__).resolve().parents[4] / "shared" / "schemas" / "golden-trees.json"
GOLDEN = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


def test_default_parity_with_golden_trees() -> None:
    assert (
        json.loads(DEFAULT_ORG_DATA.model_dump_json(exclude_none=True)) == GOLDEN["defaultTree"]
    )
    assert json.loads(DEFAULT_META.model_dump_json(exclude_none=True)) == GOLDEN["defaultMeta"]


def test_normalize_meta_legacy_keys_and_sanitizes_logo_image() -> None:
    meta = normalize_meta(GOLDEN["legacyV1Doc"]["docMeta"])
    assert meta.logo == "Empresa Legada S.A."
    assert meta.logoImage == ""
    assert meta.preparedBy == "Juan Pérez"
    assert meta.preparedRole == "Analista SGC"
    assert meta.reviewedBy == "María Soto"
    assert meta.approvedBy == "Carlos Díaz"
    assert len(meta.versions) == 2


def test_normalize_meta_invalid_payload_returns_default() -> None:
    assert normalize_meta(None) == DEFAULT_META
    assert normalize_meta("invalid") == DEFAULT_META


def test_normalize_tree_sanitizes_malformed_tree() -> None:
    normalized = normalize_tree(GOLDEN["malformedTree"])
    assert normalized is not None
    assert normalized.type == "line"
    assert normalized.title == "SIN NOMBRE"
    assert normalized.style == "primary"

    child_a, child_b = normalized.children
    assert child_a.id == "dup"
    assert child_a.type == "staff"
    assert child_a.children == ()
    assert child_b.id != "dup"


def test_normalize_theme_and_hex_validation() -> None:
    assert is_valid_hex_color("#a1B2c3") is True
    assert is_valid_hex_color("blue") is False
    assert normalize_theme(None) == DEFAULT_COMPANY_THEME
    theme = normalize_theme(
        {"primaryColor": "#112233", "highlightColor": "bad", "softColor": "#445566"}
    )
    assert theme.primaryColor == "#112233"
    assert theme.highlightColor == DEFAULT_COMPANY_THEME.highlightColor
    assert theme.softColor == "#445566"


def test_normalize_meta_fallbacks_and_versions_sanitization() -> None:
    # Claves presentes con tipo inválido caen al fallback; versiones no-lista usan default
    meta = normalize_meta(
        {
            "logo": 123,
            "version": 456,
            "date": None,
            "logoImage": "https://ejemplo.com/logo.png",
            "versions": "no-es-lista",
        }
    )
    assert meta.logo == DEFAULT_META.logo
    assert meta.version == DEFAULT_META.version
    assert meta.date == DEFAULT_META.date
    assert meta.logoImage == ""
    assert meta.versions == DEFAULT_META.versions

    # Lista de versiones con elementos inválidos y válidos
    meta2 = normalize_meta(
        {
            "logo": "Empresa",
            "logoImage": "data:image/png;base64,AAA",
            "versions": [
                "entrada-invalida",
                None,
                {"ver": 3, "desc": "Nota", "resp": "Ana", "date": "2026-01-01"},
            ],
        }
    )
    assert meta2.logoImage == "data:image/png;base64,AAA"
    assert len(meta2.versions) == 1
    assert meta2.versions[0].ver == "3"
    assert meta2.versions[0].resp == "Ana"


def test_normalize_meta_legacy_keys() -> None:
    legacy = normalize_meta(
        {
            "logo": "Legado",
            "elaborado": "Elab",
            "cargoElab": "Cargo E",
            "revisado": "Rev",
            "cargoRev": "Cargo R",
            "aprobado": "Apr",
            "cargoApr": "Cargo A",
        }
    )
    assert legacy.preparedBy == "Elab"
    assert legacy.preparedRole == "Cargo E"
    assert legacy.reviewedBy == "Rev"
    assert legacy.reviewedRole == "Cargo R"
    assert legacy.approvedBy == "Apr"
    assert legacy.approvedRole == "Cargo A"


def test_normalize_tree_rejects_invalid_roots_and_sanitizes_children() -> None:
    assert normalize_tree(None) is None
    assert normalize_tree({"title": 123}) is None
    assert normalize_tree([1, 2]) is None

    tree = normalize_tree(
        {
            "id": "root",
            "title": "Raíz",
            "type": "staff",  # raíz siempre debe ser line
            "children": [
                "no-es-nodo",
                {"id": None, "title": "  ", "type": "desconocido", "style": "raro"},
                {"id": "staff-1", "title": "Asistente", "type": "staff", "children": []},
            ],
        }
    )
    assert tree is not None
    assert tree.type == "line"
    assert len(tree.children) == 2
    child_invalid, child_staff = tree.children
    assert child_invalid.title == "SIN NOMBRE"
    assert child_invalid.type == "line"
    assert child_invalid.style == "primary"
    assert child_staff.type == "staff"
    assert child_staff.children == ()

    # Sin lista de hijos válida: children queda vacío
    leaf = normalize_tree({"id": "solo", "title": "Único", "children": "no-lista"})
    assert leaf is not None
    assert leaf.children == ()

    # ID duplicado en hijos: se desambigua
    dup = normalize_tree(
        {
            "id": "root",
            "title": "Raíz",
            "children": [
                {"id": "dup", "title": "A"},
                {"id": "dup", "title": "B"},
            ],
        }
    )
    assert dup is not None
    assert dup.children[0].id == "dup"
    assert dup.children[1].id != "dup"
