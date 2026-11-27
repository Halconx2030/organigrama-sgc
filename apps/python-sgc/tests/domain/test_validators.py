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
    assert json.loads(DEFAULT_ORG_DATA.model_dump_json()) == GOLDEN["defaultTree"]
    assert json.loads(DEFAULT_META.model_dump_json()) == GOLDEN["defaultMeta"]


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
