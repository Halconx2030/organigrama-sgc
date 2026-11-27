"""Exportador e importador de matrices SGC en formato Excel (.xlsx)."""

from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook, load_workbook

from sgc_orgchart.domain.models import (
    CompanyProfile,
    DocumentMeta,
    OrgChartEntry,
    OrgNode,
    VersionEntry,
)
from sgc_orgchart.domain.validators import normalize_meta, normalize_tree


def _flatten_nodes(
    node: OrgNode,
    parent_id: str | None,
    level: int,
    rows: list[tuple[str, str, str, str, str, int]],
) -> None:
    rows.append((node.id, parent_id or "", node.title, node.type, node.style, level))
    for child in node.children:
        _flatten_nodes(child, node.id, level + 1, rows)


def export_to_excel(company: CompanyProfile, chart: OrgChartEntry) -> bytes:
    """Exporta un organigrama y sus metadatos SGC a un libro Excel multipestaña."""
    wb = Workbook()

    ws_nodes = wb.active
    assert ws_nodes is not None
    ws_nodes.title = "Cargos"
    ws_nodes.append(["id", "parent_id", "title", "type", "style", "level"])
    node_rows: list[tuple[str, str, str, str, str, int]] = []
    _flatten_nodes(chart.orgTree, None, 0, node_rows)
    for row in node_rows:
        ws_nodes.append(list(row))

    ws_meta = wb.create_sheet("Metadatos_SGC")
    ws_meta.append(["campo", "valor"])
    meta_pairs = [
        ("company_name", company.name),
        ("chart_name", chart.name),
        ("logo", chart.docMeta.logo),
        ("version", chart.docMeta.version),
        ("date", chart.docMeta.date),
        ("preparedBy", chart.docMeta.preparedBy),
        ("preparedRole", chart.docMeta.preparedRole),
        ("reviewedBy", chart.docMeta.reviewedBy),
        ("reviewedRole", chart.docMeta.reviewedRole),
        ("approvedBy", chart.docMeta.approvedBy),
        ("approvedRole", chart.docMeta.approvedRole),
    ]
    for key, val in meta_pairs:
        ws_meta.append([key, val])

    ws_ver = wb.create_sheet("Control_Cambios")
    ws_ver.append(["ver", "desc", "resp", "date"])
    for v in chart.docMeta.versions:
        ws_ver.append([v.ver, v.desc, v.resp, v.date])

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _build_tree_from_rows(rows: list[tuple[str, str, str, str, str]]) -> OrgNode | None:
    if not rows:
        return None
    children_map: dict[str, list[dict[str, object]]] = {}
    nodes_by_id: dict[str, dict[str, object]] = {}
    root_id: str | None = None

    for node_id, parent_id, title, rtype, style in rows:
        node_dict: dict[str, object] = {
            "id": node_id,
            "title": title,
            "type": rtype,
            "style": style,
            "children": [],
        }
        nodes_by_id[node_id] = node_dict
        if not parent_id:
            if root_id is None:
                root_id = node_id
        else:
            children_map.setdefault(parent_id, []).append(node_dict)

    if root_id is None:
        root_id = rows[0][0]

    for nid, nd in nodes_by_id.items():
        nd["children"] = children_map.get(nid, [])

    return normalize_tree(nodes_by_id[root_id])


def import_chart_from_excel(xlsx_bytes: bytes) -> tuple[OrgNode, DocumentMeta] | None:
    """Importa y valida un organigrama y metadatos SGC desde un libro Excel (.xlsx)."""
    wb = load_workbook(BytesIO(xlsx_bytes), data_only=True)
    if "Cargos" not in wb.sheetnames:
        return None

    ws_nodes = wb["Cargos"]
    raw_rows: list[tuple[str, str, str, str, str]] = []
    for row in ws_nodes.iter_rows(min_row=2, values_only=True):
        if not row or not row[0]:
            continue
        raw_rows.append(
            (
                str(row[0]).strip(),
                str(row[1] or "").strip(),
                str(row[2] or "SIN NOMBRE").strip(),
                str(row[3] or "line").strip(),
                str(row[4] or "primary").strip(),
            )
        )

    tree = _build_tree_from_rows(raw_rows)
    if tree is None:
        return None

    meta_dict: dict[str, object] = {}
    if "Metadatos_SGC" in wb.sheetnames:
        for row in wb["Metadatos_SGC"].iter_rows(min_row=2, values_only=True):
            if row and row[0] is not None:
                meta_dict[str(row[0])] = "" if row[1] is None else str(row[1])

    versions: list[dict[str, str]] = []
    if "Control_Cambios" in wb.sheetnames:
        for row in wb["Control_Cambios"].iter_rows(min_row=2, values_only=True):
            if row and row[0] is not None:
                versions.append(
                    {
                        "ver": str(row[0] or ""),
                        "desc": str(row[1] or ""),
                        "resp": str(row[2] or ""),
                        "date": str(row[3] or ""),
                    }
                )
    if versions:
        meta_dict["versions"] = [VersionEntry(**v).model_dump() for v in versions]

    return tree, normalize_meta(meta_dict)
