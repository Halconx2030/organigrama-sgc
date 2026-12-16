import type { CompanyTheme, DocumentMeta, OrgNode } from '../domain/index.ts';
import { buildOrgChartSvgParts, paginateTree } from '../layout/index.ts';
import { renderEmptyStateHint } from './onboarding.ts';

function setText(id: string, value: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

/**
 * Renderiza encabezado SGC, tabla de últimas 4 versiones y lienzo SVG del organigrama.
 */
export function renderA4Sheet(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  selectedNodeId: string,
  theme: CompanyTheme,
  collapsedNodeIds?: ReadonlySet<string>,
): void {
  const logoTextEl = document.getElementById('docLogo');
  const logoImgEl = document.getElementById('docLogoImg') as HTMLImageElement | null;
  if (logoTextEl && logoImgEl) {
    if (docMeta.logoImage) {
      logoImgEl.src = docMeta.logoImage;
      logoImgEl.classList.remove('hidden');
      logoTextEl.classList.add('hidden');
    } else {
      logoImgEl.removeAttribute('src');
      logoImgEl.classList.add('hidden');
      logoTextEl.classList.remove('hidden');
      logoTextEl.textContent = docMeta.logo;
    }
  }

  setText('docVersion', docMeta.version);
  setText('docDate', docMeta.date);
  setText('docElaborado', docMeta.preparedBy);
  setText('docCargoElab', docMeta.preparedRole);
  setText('docRevisado', docMeta.reviewedBy);
  setText('docCargoRev', docMeta.reviewedRole);
  setText('docAprobado', docMeta.approvedBy);
  setText('docCargoApr', docMeta.approvedRole);
  renderEmptyStateHint(orgTree);

  const pageCount = paginateTree(orgTree).length;
  setText(
    'pageIndicator',
    pageCount === 1
      ? 'El organigrama ocupa 1 página A4'
      : `El organigrama ocupa ${pageCount} páginas A4`,
  );

  const tbody = document.getElementById('versionTableBody');
  if (tbody) {
    tbody.innerHTML = '';
    const visible = docMeta.versions.slice(-4);
    visible.forEach((v, idx) => {
      const tr = document.createElement('tr');
      const isLast = idx === visible.length - 1;
      const cells = [v.ver, v.desc, v.resp, v.date];
      cells.forEach((val, colIdx) => {
        const td = document.createElement('td');
        if (isLast && colIdx < 2) {
          const strong = document.createElement('strong');
          strong.textContent = val;
          td.appendChild(strong);
        } else {
          td.textContent = val;
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  const svgEl = document.getElementById('orgSvg');
  if (svgEl) {
    const { layout, innerSvg } = buildOrgChartSvgParts(orgTree, {
      selectedNodeId,
      theme,
      standalone: false,
      collapsedNodeIds,
    });
    const { x, y, width, height } = layout.viewBox;
    svgEl.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
    svgEl.innerHTML = innerSvg;
  }
}
