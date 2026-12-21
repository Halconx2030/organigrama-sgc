"""Revisión documental pura y determinista del organigrama y metadatos SGC."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from .models import DocumentMeta, OrgNode

ValidationSeverity = Literal["error", "warning"]
ValidationCode = Literal[
    "EMPTY_TITLE",
    "DUPLICATE_TITLE",
    "MISSING_HOLDER",
    "UNFILLED_VACANCIES",
    "MISSING_META_FIELD",
    "MISSING_VERSIONS",
    "INCOMPLETE_VERSION",
]

_META_FIELDS: tuple[tuple[str, str], ...] = (
    ("logo", "Logo"),
    ("version", "Versión"),
    ("date", "Fecha"),
    ("preparedBy", "Elaborado por"),
    ("preparedRole", "Cargo del elaborador"),
    ("reviewedBy", "Revisado por"),
    ("reviewedRole", "Cargo del revisor"),
    ("approvedBy", "Aprobado por"),
    ("approvedRole", "Cargo del aprobador"),
)
_SIN_NOMBRE = "SIN NOMBRE"
_WHITESPACE_RE = re.compile(r"\s+")


@dataclass(frozen=True)
class ValidationIssue:
    """Aviso de revisión documental con código estable y mensaje legible."""

    code: ValidationCode
    severity: ValidationSeverity
    message: str
    node_id: str | None = None
    field: str | None = None

    def to_dict(self) -> dict[str, str]:
        """Serializa el aviso con claves camelCase compatibles con Web TS."""
        data = {"code": self.code, "severity": self.severity, "message": self.message}
        if self.node_id is not None:
            data["nodeId"] = self.node_id
        if self.field is not None:
            data["field"] = self.field
        return data


@dataclass(frozen=True)
class ValidationReport:
    """Resultado de `validate_chart` con conteos y estado global."""

    issues: tuple[ValidationIssue, ...]
    error_count: int
    warning_count: int
    ok: bool

    def to_dict(self) -> dict[str, object]:
        """Serializa el reporte con claves camelCase compatibles con Web TS."""
        return {
            "issues": [issue.to_dict() for issue in self.issues],
            "errorCount": self.error_count,
            "warningCount": self.warning_count,
            "ok": self.ok,
        }


def _normalize_title(title: str) -> str:
    return _WHITESPACE_RE.sub(" ", title.strip()).upper()


def _is_blank_title(node: OrgNode) -> bool:
    normalized = _normalize_title(node.title)
    return normalized == "" or normalized == _SIN_NOMBRE


def _count_titles(root: OrgNode) -> dict[str, int]:
    counts: dict[str, int] = {}

    def visit(node: OrgNode) -> None:
        if not _is_blank_title(node):
            key = _normalize_title(node.title)
            counts[key] = counts.get(key, 0) + 1
        for child in node.children:
            visit(child)

    visit(root)
    return counts


def _title_issues(node: OrgNode, counts: dict[str, int]) -> list[ValidationIssue]:
    if _is_blank_title(node):
        return [
            ValidationIssue(
                code="EMPTY_TITLE",
                severity="error",
                message="Cargo sin título en el organigrama.",
                node_id=node.id,
            )
        ]
    key = _normalize_title(node.title)
    count = counts.get(key, 0)
    if count > 1:
        return [
            ValidationIssue(
                code="DUPLICATE_TITLE",
                severity="warning",
                message=f'Título duplicado: "{key}" ({count} cargos).',
                node_id=node.id,
            )
        ]
    return []


def _staffing_issues(node: OrgNode) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    display_title = node.title.strip() or _SIN_NOMBRE
    if (node.positions or 0) > 0 and not (node.holder or "").strip():
        issues.append(
            ValidationIssue(
                code="MISSING_HOLDER",
                severity="warning",
                message=f'El cargo "{display_title}" tiene dotación definida sin titular.',
                node_id=node.id,
            )
        )
    vacancies = node.vacancies or 0
    if vacancies > 0:
        noun = "vacante" if vacancies == 1 else "vacantes"
        issues.append(
            ValidationIssue(
                code="UNFILLED_VACANCIES",
                severity="warning",
                message=f'El cargo "{display_title}" tiene {vacancies} {noun} sin cubrir.',
                node_id=node.id,
            )
        )
    return issues


def _collect_tree_issues(
    node: OrgNode,
    counts: dict[str, int],
    issues: list[ValidationIssue],
) -> None:
    issues.extend(_title_issues(node, counts))
    issues.extend(_staffing_issues(node))
    for child in node.children:
        _collect_tree_issues(child, counts, issues)


def _effective_meta_value(doc_meta: DocumentMeta, field: str) -> str:
    if field == "logo":
        return "ok" if doc_meta.logoImage.strip() else doc_meta.logo
    return str(getattr(doc_meta, field))


def _collect_meta_issues(doc_meta: DocumentMeta, issues: list[ValidationIssue]) -> None:
    for field, label in _META_FIELDS:
        if _effective_meta_value(doc_meta, field).strip() == "":
            issues.append(
                ValidationIssue(
                    code="MISSING_META_FIELD",
                    severity="error",
                    message=f'El campo "{label}" está vacío.',
                    field=field,
                )
            )


def _collect_version_issues(doc_meta: DocumentMeta, issues: list[ValidationIssue]) -> None:
    if not doc_meta.versions:
        issues.append(
            ValidationIssue(
                code="MISSING_VERSIONS",
                severity="warning",
                message="No hay versiones registradas en el control de cambios.",
                field="versions",
            )
        )
        return
    for index, entry in enumerate(doc_meta.versions, start=1):
        values = (entry.ver, entry.desc, entry.resp, entry.date)
        if any(value.strip() == "" for value in values):
            issues.append(
                ValidationIssue(
                    code="INCOMPLETE_VERSION",
                    severity="warning",
                    message=f"La fila {index} del control de cambios está incompleta.",
                    field="versions",
                )
            )


def validate_chart(org_tree: OrgNode, doc_meta: DocumentMeta) -> ValidationReport:
    """Revisa el organigrama y metadatos SGC con avisos deterministas.

    El orden es estable: recorrido pre-order del árbol, campos de metadatos en
    orden fijo y control de cambios. `ok` es verdadero solo sin avisos.
    """
    issues: list[ValidationIssue] = []
    counts = _count_titles(org_tree)
    _collect_tree_issues(org_tree, counts, issues)
    _collect_meta_issues(doc_meta, issues)
    _collect_version_issues(doc_meta, issues)
    error_count = sum(1 for issue in issues if issue.severity == "error")
    warning_count = len(issues) - error_count
    return ValidationReport(
        issues=tuple(issues),
        error_count=error_count,
        warning_count=warning_count,
        ok=len(issues) == 0,
    )
