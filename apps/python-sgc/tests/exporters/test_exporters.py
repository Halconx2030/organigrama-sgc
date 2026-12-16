"""Pruebas unitarias de exportadores SVG, PNG, PDF A4 y Excel."""

import json
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image
from reportlab.pdfbase import pdfmetrics

from sgc_orgchart.domain import (
    create_default_workspace,
    get_active_chart,
    get_active_company,
    normalize_tree,
)
from sgc_orgchart.exporters import (
    export_to_excel,
    export_to_pdf,
    export_to_png,
    export_to_svg,
    import_chart_from_excel,
    pdf_exporter,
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


def test_export_pdf_handles_long_and_accented_text() -> None:
    ws = create_default_workspace()
    chart = get_active_chart(ws)
    tree = chart.orgTree.model_copy(
        update={"title": "GERENTE GENERAL DE OPERACIONES, LOGÍSTICA Y CALIDAD ÑANDÚ"}
    )
    meta = chart.docMeta.model_copy(
        update={
            "logo": "Compañía Ñandú Internacional S.A.",
            "preparedBy": "María José Muñoz",
            "preparedRole": "Jefa de Calidad y Procesos Internacionales",
            "versions": (
                *chart.docMeta.versions,
                chart.docMeta.versions[-1].model_copy(
                    update={
                        "desc": (
                            "Actualización integral del organigrama con cargos "
                            "internacionales y ÑANDÚ"
                        ),
                        "resp": "María José Muñoz",
                    }
                ),
            ),
        }
    )
    pdf_bytes = export_to_pdf(tree, meta)
    assert pdf_bytes.startswith(b"%PDF-")
    assert pdf_bytes.rstrip().endswith(b"%%EOF")
    assert len(pdf_bytes) > 1500


def test_clip_text_uses_ellipsis_and_respects_width() -> None:
    long_text = "JEFE DE OPERACIONES INTERNACIONALES Y LOGÍSTICA ESTRATÉGICA"
    clipped = pdf_exporter._clip_text(long_text, "Helvetica", 8, 60)
    assert clipped.endswith("...")
    assert clipped != long_text
    assert pdfmetrics.stringWidth(clipped, "Helvetica", 8) <= 60
    assert pdf_exporter._clip_text("CORTO", "Helvetica", 8, 200) == "CORTO"
    assert pdf_exporter._clip_text(long_text, "Helvetica", 8, 0) == ""


def test_register_pdf_fonts_falls_back_to_helvetica_without_ttf(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    missing = [Path("no-existe-regular.ttf")]
    monkeypatch.setattr(pdf_exporter, "_font_candidates", lambda: (missing, missing, missing))
    assert pdf_exporter._register_pdf_fonts() == (
        "Helvetica",
        "Helvetica-Bold",
        "Helvetica-Oblique",
    )


def test_export_pdf_multipage_large_tree() -> None:
    golden_path = (
        Path(__file__).resolve().parents[4] / "shared" / "schemas" / "golden-trees.json"
    )
    golden = json.loads(golden_path.read_text(encoding="utf-8"))
    large_tree = normalize_tree(golden["largeTree41"])
    assert large_tree is not None

    ws = create_default_workspace()
    company = get_active_company(ws)
    chart = get_active_chart(ws)

    single_pdf = export_to_pdf(chart.orgTree, chart.docMeta, company.theme)
    multi_pdf = export_to_pdf(large_tree, chart.docMeta, company.theme)
    assert multi_pdf.startswith(b"%PDF-")
    assert multi_pdf.rstrip().endswith(b"%%EOF")

    import re

    single_pages = re.findall(rb"/Type\s*/Page\b", single_pdf)
    multi_pages = re.findall(rb"/Type\s*/Page\b", multi_pdf)
    assert len(single_pages) == 1
    assert len(multi_pages) >= 2
    assert len(multi_pdf) > len(single_pdf)
