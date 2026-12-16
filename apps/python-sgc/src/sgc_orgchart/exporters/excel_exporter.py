"""Exportador e importador de matrices SGC en formato Excel (.xlsx)."""

from __future__ import annotations

from io import BytesIO
from zipfile import BadZipFile, ZipFile

from openpyxl import Workbook, load_workbook
from openpyxl.worksheet.worksheet import Worksheet

from sgc_orgchart.domain.models import (
    CompanyProfile,
    DocumentMeta,
    OrgChartEntry,
    OrgNode,
    VersionEntry,
)
from sgc_orgchart.domain.validators import normalize_meta, normalize_tree

MAX_EXCEL_BYTES = 10 * 1024 * 1024
MAX_XLSX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
MAX_XLSX_ENTRIES = 2_000
MAX_XLSX_ROWS = 10_000


def _validate_xlsx_package(xlsx_bytes: bytes) -> None:
    """Rechaza archivos enormes o zip-bombs antes de abrirlos con openpyxl."""
    if len(xlsx_bytes) > MAX_EXCEL_BYTES:
        raise ValueError("El archivo Excel supera el tamaño máximo permitido.")
    try:
        with ZipFile(BytesIO(xlsx_bytes)) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_XLSX_ENTRIES:
                raise ValueError("El archivo Excel contiene demasiadas entradas.")
            if sum(info.file_size for info in infos) > MAX_XLSX_UNCOMPRESSED_BYTES:
                raise ValueError("El archivo Excel se expande más de lo permitido.")
    except BadZipFile as exc:
        raise ValueError("El archivo no es un libro .xlsx válido.") from exc


NodeRow = tuple[str, str, str, str, str, int, str, int | None, int | None]
ImportRow = tuple[str, str, str, str, str, str, object, object]


def _flatten_nodes(
    node: OrgNode,
    parent_id: str | None,
    level: int,
    rows: list[NodeRow],
) -> None:
    rows.append(
        (
            node.id,
            parent_id or "",
            node.title,
            node.type,
            node.style,
            level,
            node.holder or "",
            node.positions,
            node.vacancies,
        )
    )
    for child in node.children:
        _flatten_nodes(child, node.id, level + 1, rows)


def export_to_excel(company: CompanyProfile, chart: OrgChartEntry) -> bytes:
    """Exporta un organigrama y sus metadatos SGC a un libro Excel multipestaña."""
    wb = Workbook()

    ws_nodes = wb.active
    assert ws_nodes is not None
    ws_nodes.title = "Cargos"
    ws_nodes.append(
        ["id", "parent_id", "title", "type", "style", "level", "holder", "positions", "vacancies"]
    )
    node_rows: list[NodeRow] = []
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


def _build_tree_from_rows(rows: list[ImportRow]) -> OrgNode | None:
    if not rows:
        return None
    children_map: dict[str, list[dict[str, object]]] = {}
    nodes_by_id: dict[str, dict[str, object]] = {}
    root_id: str | None = None

    for node_id, parent_id, title, rtype, style, holder, positions, vacancies in rows:
        node_dict: dict[str, object] = {
            "id": node_id,
            "title": title,
            "type": rtype,
            "style": style,
            "children": [],
            "holder": holder,
            "positions": positions,
            "vacancies": vacancies,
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


def _read_node_rows(ws_nodes: Worksheet) -> list[ImportRow]:
    raw_rows: list[ImportRow] = []
    for row in ws_nodes.iter_rows(min_row=2, values_only=True):
        if not row or not row[0]:
            continue
        if len(raw_rows) >= MAX_XLSX_ROWS:
            raise ValueError("El archivo Excel supera el número máximo de filas.")
        holder = str(row[6]).strip() if len(row) > 6 and row[6] is not None else ""
        positions = row[7] if len(row) > 7 else None
        vacancies = row[8] if len(row) > 8 else None
        raw_rows.append(
            (
                str(row[0]).strip(),
                str(row[1] or "").strip(),
                str(row[2] or "SIN NOMBRE").strip(),
                str(row[3] or "line").strip(),
                str(row[4] or "primary").strip(),
                holder,
                positions,
                vacancies,
            )
        )
    return raw_rows


def _read_meta_dict(wb: Workbook) -> dict[str, object]:
    meta_dict: dict[str, object] = {}
    if "Metadatos_SGC" not in wb.sheetnames:
        return meta_dict
    for row in wb["Metadatos_SGC"].iter_rows(min_row=2, values_only=True):
        if row and row[0] is not None:
            meta_dict[str(row[0])] = "" if row[1] is None else str(row[1])
    return meta_dict


def _read_versions(wb: Workbook) -> list[dict[str, str]]:
    versions: list[dict[str, str]] = []
    if "Control_Cambios" not in wb.sheetnames:
        return versions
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
    return versions


def import_chart_from_excel(xlsx_bytes: bytes) -> tuple[OrgNode, DocumentMeta] | None:
    """Importa y valida un organigrama y metadatos SGC desde un libro Excel (.xlsx)."""
    _validate_xlsx_package(xlsx_bytes)
    wb = load_workbook(BytesIO(xlsx_bytes), data_only=True, read_only=True)
    try:
        if "Cargos" not in wb.sheetnames:
            return None

        raw_rows = _read_node_rows(wb["Cargos"])
        tree = _build_tree_from_rows(raw_rows)
        if tree is None:
            return None

        meta_dict = _read_meta_dict(wb)
        versions = _read_versions(wb)
        if versions:
            meta_dict["versions"] = [VersionEntry(**v).model_dump() for v in versions]

        return tree, normalize_meta(meta_dict)
    finally:
        wb.close()
