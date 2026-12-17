"""Validadores y normalizadores en fronteras del dominio SGC."""

from __future__ import annotations

import math
import re
from collections.abc import Mapping

from .defaults import DEFAULT_COMPANY_THEME, DEFAULT_META
from .models import (
    CompanyTheme,
    DocumentMeta,
    NodePosition,
    NodeStyle,
    OrgNode,
    RelationType,
    VersionEntry,
)

VALID_STYLES: frozenset[str] = frozenset({"primary", "highlight", "soft"})
VALID_TYPES: frozenset[str] = frozenset({"line", "staff"})
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


def _pick_text(primary: object, legacy: object, fallback: str) -> str:
    if isinstance(primary, str):
        return primary
    if isinstance(legacy, str):
        return legacy
    return fallback


def _normalize_version(raw: object) -> VersionEntry | None:
    if not isinstance(raw, Mapping):
        return None
    ver_raw = raw.get("ver")
    ver = str(ver_raw) if isinstance(ver_raw, (str, int)) else ""
    desc = str(raw.get("desc")) if isinstance(raw.get("desc"), str) else ""
    resp = str(raw.get("resp")) if isinstance(raw.get("resp"), str) else ""
    date = str(raw.get("date")) if isinstance(raw.get("date"), str) else ""
    return VersionEntry(ver=ver, desc=desc, resp=resp, date=date)


def normalize_meta(raw: object) -> DocumentMeta:
    """Normaliza metadatos SGC aceptando claves modernas y legadas."""
    if not isinstance(raw, Mapping):
        return DEFAULT_META

    raw_versions = raw.get("versions")
    if isinstance(raw_versions, list):
        versions = tuple(v for item in raw_versions if (v := _normalize_version(item)) is not None)
    else:
        versions = DEFAULT_META.versions

    raw_logo_image = raw.get("logoImage")
    safe_logo_image = (
        raw_logo_image
        if isinstance(raw_logo_image, str) and raw_logo_image.startswith("data:image/")
        else ""
    )

    return DocumentMeta(
        logo=_pick_text(raw.get("logo"), None, DEFAULT_META.logo),
        logoImage=safe_logo_image,
        version=_pick_text(raw.get("version"), None, DEFAULT_META.version),
        date=_pick_text(raw.get("date"), None, DEFAULT_META.date),
        preparedBy=_pick_text(raw.get("preparedBy"), raw.get("elaborado"), DEFAULT_META.preparedBy),
        preparedRole=_pick_text(
            raw.get("preparedRole"), raw.get("cargoElab"), DEFAULT_META.preparedRole
        ),
        reviewedBy=_pick_text(raw.get("reviewedBy"), raw.get("revisado"), DEFAULT_META.reviewedBy),
        reviewedRole=_pick_text(
            raw.get("reviewedRole"), raw.get("cargoRev"), DEFAULT_META.reviewedRole
        ),
        approvedBy=_pick_text(raw.get("approvedBy"), raw.get("aprobado"), DEFAULT_META.approvedBy),
        approvedRole=_pick_text(
            raw.get("approvedRole"), raw.get("cargoApr"), DEFAULT_META.approvedRole
        ),
        versions=versions,
    )


def _safe_holder(raw: object) -> str | None:
    if isinstance(raw, str):
        value = raw.strip()[:120]
        return value or None
    return None


def _safe_non_negative_int(raw: object) -> int | None:
    if isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        return raw if raw >= 0 else None
    if isinstance(raw, float):
        return int(raw) if raw.is_integer() and raw >= 0 else None
    if isinstance(raw, str) and raw.strip().isdigit():
        return int(raw.strip())
    return None


def _safe_position(raw: object) -> NodePosition | None:
    if not isinstance(raw, Mapping):
        return None
    x = raw.get("x")
    y = raw.get("y")
    if (
        isinstance(x, bool)
        or isinstance(y, bool)
        or not isinstance(x, (int, float))
        or not isinstance(y, (int, float))
        or not math.isfinite(float(x))
        or not math.isfinite(float(y))
    ):
        return None
    return NodePosition(x=float(x), y=float(y))


def _sanitize_node(raw: object, is_root: bool, seen_ids: set[str]) -> OrgNode | None:
    if not isinstance(raw, Mapping):
        return None

    raw_id = raw.get("id")
    safe_id = (
        raw_id.strip()
        if isinstance(raw_id, str) and raw_id.strip()
        else f"node-{len(seen_ids) + 1}"
    )
    while safe_id in seen_ids:
        safe_id = f"{safe_id}-{len(seen_ids) + 1}"
    seen_ids.add(safe_id)

    raw_type = raw.get("type")
    if is_root:
        safe_type: RelationType = "line"
    elif isinstance(raw_type, str) and raw_type in VALID_TYPES:
        safe_type = raw_type  # type: ignore[assignment]
    else:
        safe_type = "line"

    raw_style = raw.get("style")
    safe_style: NodeStyle = (
        raw_style  # type: ignore[assignment]
        if isinstance(raw_style, str) and raw_style in VALID_STYLES
        else "primary"
    )

    raw_title = raw.get("title")
    safe_title = (
        raw_title.strip() if isinstance(raw_title, str) and raw_title.strip() else "SIN NOMBRE"
    )

    # Los nodos staff son hojas de apoyo y no pueden contener sub-áreas dependientes
    raw_children = raw.get("children")
    if safe_type == "staff" or not isinstance(raw_children, list):
        safe_children: tuple[OrgNode, ...] = ()
    else:
        safe_children = tuple(
            child
            for item in raw_children
            if (child := _sanitize_node(item, False, seen_ids)) is not None
        )

    safe_holder = _safe_holder(raw.get("holder"))
    safe_position = _safe_position(raw.get("position"))
    safe_positions = _safe_non_negative_int(raw.get("positions"))
    safe_vacancies = _safe_non_negative_int(raw.get("vacancies"))
    if safe_vacancies is not None:
        safe_vacancies = min(safe_vacancies, safe_positions) if safe_positions is not None else None

    return OrgNode(
        id=safe_id,
        title=safe_title,
        style=safe_style,
        type=safe_type,
        children=safe_children,
        holder=safe_holder,
        positions=safe_positions,
        vacancies=safe_vacancies,
        position=safe_position,
    )


def normalize_tree(raw: object) -> OrgNode | None:
    """Valida y sanea recursivamente un árbol importado garantizando IDs únicos y reglas staff."""
    if not isinstance(raw, Mapping) or not isinstance(raw.get("title"), str):
        return None
    return _sanitize_node(raw, True, set())


def is_valid_hex_color(value: object) -> bool:
    """Verifica si el valor corresponde a un color hexadecimal #RRGGBB."""
    return isinstance(value, str) and bool(HEX_COLOR_RE.match(value))


def normalize_theme(raw: object) -> CompanyTheme:
    """Normaliza la paleta de colores corporativa con respaldo seguro."""
    if not isinstance(raw, Mapping):
        return DEFAULT_COMPANY_THEME

    primary = raw.get("primaryColor")
    highlight = raw.get("highlightColor")
    soft = raw.get("softColor")
    return CompanyTheme(
        primaryColor=primary
        if isinstance(primary, str) and is_valid_hex_color(primary)
        else DEFAULT_COMPANY_THEME.primaryColor,
        highlightColor=highlight
        if isinstance(highlight, str) and is_valid_hex_color(highlight)
        else DEFAULT_COMPANY_THEME.highlightColor,
        softColor=soft
        if isinstance(soft, str) and is_valid_hex_color(soft)
        else DEFAULT_COMPANY_THEME.softColor,
    )
