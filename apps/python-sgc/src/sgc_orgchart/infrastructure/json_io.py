"""Serialización e importación JSON v1/v2 interoperable con apps/web-ts."""

from __future__ import annotations

import json
from collections.abc import Mapping
from datetime import UTC, datetime

from sgc_orgchart.domain import (
    DocumentMeta,
    MultiCompanyWorkspace,
    OrgChartDocumentV1,
    OrgNode,
    migrate_v1_to_workspace,
    normalize_meta,
    normalize_tree,
)


def export_workspace_json(workspace: MultiCompanyWorkspace) -> str:
    """Serializa todo el espacio multi-empresa en formato schemaVersion=2."""
    return workspace.model_dump_json(indent=2, exclude_none=True)


def export_chart_v1_json(org_tree: OrgNode, doc_meta: DocumentMeta) -> str:
    """Serializa un único organigrama en formato v1 compatible con el prototipo."""
    doc = OrgChartDocumentV1(
        schemaVersion=1,
        exportedAt=datetime.now(UTC).isoformat(),
        orgTree=org_tree,
        docMeta=doc_meta,
    )
    return doc.model_dump_json(indent=2, exclude_none=True)


def parse_imported_json(
    json_text: str,
) -> tuple[str, MultiCompanyWorkspace | tuple[OrgNode, DocumentMeta | None]] | None:
    """Detecta e importa JSON v2 (workspace completo) o v1/árbol suelto."""
    try:
        parsed: object = json.loads(json_text)
    except json.JSONDecodeError:
        return None

    if not isinstance(parsed, Mapping):
        return None

    if parsed.get("schemaVersion") == 2:
        try:
            ws = MultiCompanyWorkspace.model_validate(parsed)
            return ("workspace-v2", ws)
        except Exception:
            migrated = migrate_v1_to_workspace(parsed)
            return ("workspace-v2", migrated) if migrated is not None else None

    tree_candidate = parsed.get("orgTree", parsed)
    valid_tree = normalize_tree(tree_candidate)
    if valid_tree is None:
        return None

    meta = normalize_meta(parsed["docMeta"]) if "docMeta" in parsed else None
    return ("chart-v1", (valid_tree, meta))
