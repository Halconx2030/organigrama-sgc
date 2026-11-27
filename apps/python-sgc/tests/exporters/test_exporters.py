"""Pruebas unitarias de exportadores SVG, PNG, PDF A4 y Excel."""

from io import BytesIO

from PIL import Image

from sgc_orgchart.domain import create_default_workspace, get_active_chart, get_active_company
from sgc_orgchart.exporters import (
    export_to_excel,
    export_to_pdf,
    export_to_png,
    export_to_svg,
    import_chart_from_excel,
)


def test_export_svg_png_and_pdf() -> None:
    ws = create_default_workspace()
    company = get_active_company(ws)
    chart = get_active_chart(ws)

    svg_bytes = export_to_svg(chart.orgTree, company.theme)
    svg_text = svg_bytes.decode("utf-8")
    assert svg_text.startswith("<?xml version=")
    assert "selection-ring" not in svg_text

    png_bytes = export_to_png(chart.orgTree, company.theme, scale=2.0)
    assert png_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    img = Image.open(BytesIO(png_bytes))
    assert img.width >= 1800
    assert img.height >= 840

    pdf_bytes = export_to_pdf(chart.orgTree, chart.docMeta, company.theme)
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 1500


def test_excel_round_trip() -> None:
    ws = create_default_workspace()
    company = get_active_company(ws)
    chart = get_active_chart(ws)

    xlsx_bytes = export_to_excel(company, chart)
    assert xlsx_bytes.startswith(b"PK")

    imported = import_chart_from_excel(xlsx_bytes)
    assert imported is not None
    tree, meta = imported
    assert tree.id == chart.orgTree.id
    assert tree.title == chart.orgTree.title
    assert meta.preparedBy == chart.docMeta.preparedBy
    assert len(meta.versions) == len(chart.docMeta.versions)
