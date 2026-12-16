"""Renderizado puro del documento A4 Horizontal SGC para previsualización NiceGUI."""

from __future__ import annotations

from collections.abc import Set as AbstractSet
from html import escape

from sgc_orgchart.domain.models import CompanyTheme, DocumentMeta, OrgNode
from sgc_orgchart.layout.pagination import paginate_tree
from sgc_orgchart.layout.svg_builder import build_org_chart_svg


def build_a4_document_html(
    org_tree: OrgNode,
    doc_meta: DocumentMeta,
    selected_node_id: str | None,
    theme: CompanyTheme,
    collapsed_ids: AbstractSet[str] = frozenset(),
) -> str:
    """Construye el HTML de la hoja A4 Horizontal con encabezado, SVG y control de cambios."""
    svg_markup, _ = build_org_chart_svg(
        org_tree,
        selected_node_id=selected_node_id,
        theme=theme,
        standalone=False,
        collapsed_ids=collapsed_ids,
    )

    if doc_meta.logoImage.startswith("data:image/"):
        logo_html = (
            f'<img src="{escape(doc_meta.logoImage, quote=True)}" alt="Logo empresa" '
            'style="max-height:44px;max-width:100%;object-fit:contain;margin:0 auto;'
            'display:block;" />'
        )
    else:
        logo_html = f"<span>{escape(doc_meta.logo)}</span>"

    page_count = len(paginate_tree(org_tree))
    page_word = "página" if page_count == 1 else "páginas"
    page_indicator = f"El organigrama ocupa {page_count} {page_word} A4"

    visible_versions = doc_meta.versions[-4:]
    version_rows: list[str] = []
    for idx, entry in enumerate(visible_versions):
        is_last = idx == len(visible_versions) - 1
        ver_txt = f"<strong>{escape(entry.ver)}</strong>" if is_last else escape(entry.ver)
        desc_txt = f"<strong>{escape(entry.desc)}</strong>" if is_last else escape(entry.desc)
        version_rows.append(
            f"<tr><td>{ver_txt}</td><td>{desc_txt}</td>"
            f"<td>{escape(entry.resp)}</td><td>{escape(entry.date)}</td></tr>"
        )

    return f"""
<div class="a4-sheet" id="a4Sheet" aria-label="Hoja A4 del organigrama SGC">
  <div id="pageIndicator" class="page-indicator" role="status" aria-live="polite"
      aria-label="Indicador de páginas A4">{escape(page_indicator)}</div>
  <table class="sgc-table" style="flex-shrink:0;">
    <tbody>
      <tr>
        <td rowspan="2" style="width:15%;text-align:center;font-weight:800;
            font-size:15pt;color:#0369a1;">
          {logo_html}
        </td>
        <td rowspan="2" style="width:45%;text-align:center;font-weight:700;
            font-size:9pt;background:#f8fafc;">
          SISTEMA DE GESTIÓN DE CALIDAD<br/>
          <span style="font-size:11.5pt;color:#0f172a;letter-spacing:0.5px;">ORGANIGRAMA</span>
        </td>
        <td style="width:22%;font-size:7pt;line-height:1.35;">
          <strong>VERSIÓN:</strong> {escape(doc_meta.version)}<br/>
          <strong>FECHA:</strong> {escape(doc_meta.date)}
        </td>
        <td style="width:18%;font-size:7pt;line-height:1.35;">
          <strong>PÁGINA:</strong> 1 de 1
        </td>
      </tr>
      <tr>
        <td colspan="2" style="padding:0;">
          <table style="width:100%;border-collapse:collapse;font-size:6.8pt;line-height:1.25;">
            <tbody>
              <tr>
                <td style="border:none;border-right:1px solid #334155;padding:2px 5px;width:33%;">
                  <strong>Elaborado por:</strong> {escape(doc_meta.preparedBy)}<br/>
                  <strong>Cargo:</strong> {escape(doc_meta.preparedRole)}
                </td>
                <td style="border:none;border-right:1px solid #334155;padding:2px 5px;width:33%;">
                  <strong>Revisado por:</strong> {escape(doc_meta.reviewedBy)}<br/>
                  <strong>Cargo:</strong> {escape(doc_meta.reviewedRole)}
                </td>
                <td style="border:none;padding:2px 5px;width:33%;">
                  <strong>Aprobado por:</strong> {escape(doc_meta.approvedBy)}<br/>
                  <strong>Cargo:</strong> {escape(doc_meta.approvedRole)}
                </td>
              </tr>
            </tbody>
          </table>
        </td>
      </tr>
    </tbody>
  </table>

  <div style="flex:1;width:100%;display:flex;align-items:center;justify-content:center;
      overflow:hidden;margin:4px 0;">
    {svg_markup}
  </div>

  <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;">
    <table class="version-table">
      <thead>
        <tr>
          <th style="width:10%;">Versión</th>
          <th style="width:56%;">Cambios realizados</th>
          <th style="width:20%;">Responsable</th>
          <th style="width:14%;">Fecha</th>
        </tr>
      </thead>
      <tbody>{"".join(version_rows)}</tbody>
    </table>
    <div style="width:30%;font-size:7pt;color:#475569;text-align:right;font-style:italic;">
      La impresión o copia de este documento constituye una Copia No Controlada.
    </div>
  </div>
</div>
"""
