import type { CompanyTheme, DocumentMeta, OrgNode } from '../domain/index.ts';
import type { PageSlice } from '../layout/index.ts';
import { buildPagedOrgChartSvgParts, paginateTree } from '../layout/index.ts';
import { renderEmptyStateHint } from './onboarding.ts';

function setText(id: string, value: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function clearIds(root: Element): void {
  root.removeAttribute('id');
  root.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
}

function renderDocLogo(docMeta: DocumentMeta): void {
  const logoTextEl = document.getElementById('docLogo');
  const logoImgEl = document.getElementById('docLogoImg') as HTMLImageElement | null;
  if (!logoTextEl || !logoImgEl) return;
  if (docMeta.logoImage) {
    logoImgEl.src = docMeta.logoImage;
    logoImgEl.classList.remove('hidden');
    logoTextEl.classList.add('hidden');
    return;
  }
  logoImgEl.removeAttribute('src');
  logoImgEl.classList.add('hidden');
  logoTextEl.classList.remove('hidden');
  logoTextEl.textContent = docMeta.logo;
}

function renderVersionTable(docMeta: DocumentMeta): void {
  const tbody = document.getElementById('versionTableBody');
  if (!tbody) return;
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

function renderSliceSvg(
  svg: Element | null,
  slice: PageSlice | undefined,
  selectedNodeId: string,
  theme: CompanyTheme,
  collapsedNodeIds?: ReadonlySet<string>,
): void {
  if (!svg) return;
  const { viewBox, innerSvg } = buildPagedOrgChartSvgParts(slice?.roots ?? [], {
    selectedNodeId,
    theme,
    standalone: false,
    collapsedNodeIds,
  });
  svg.setAttribute('viewBox', `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`);
  svg.innerHTML = innerSvg;
}

function renderExtraSheets(
  baseSheet: HTMLElement,
  container: Element,
  pages: readonly PageSlice[],
  selectedNodeId: string,
  theme: CompanyTheme,
  collapsedNodeIds?: ReadonlySet<string>,
): void {
  const pageCount = pages.length;
  for (let i = 1; i < pageCount; i++) {
    const slice = pages[i];
    if (!slice) continue;
    const clone = baseSheet.cloneNode(true) as HTMLElement;
    clearIds(clone);
    clone.classList.add('a4-sheet-extra');
    clone.classList.toggle('a4-page-break', i < pageCount - 1);
    const pageLabel = clone.querySelector('.doc-page-total');
    if (pageLabel) pageLabel.textContent = `${slice.pageNumber} de ${pageCount}`;
    renderSliceSvg(clone.querySelector('svg'), slice, selectedNodeId, theme, collapsedNodeIds);
    container.appendChild(clone);
  }
}

/**
 * Renderiza encabezado SGC, tabla de últimas 4 versiones y una hoja A4 por página
 * de paginación, numerando cada hoja.
 */
export function renderA4Sheet(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  selectedNodeId: string,
  theme: CompanyTheme,
  collapsedNodeIds?: ReadonlySet<string>,
): void {
  renderDocLogo(docMeta);
  setText('docVersion', docMeta.version);
  setText('docDate', docMeta.date);
  setText('docElaborado', docMeta.preparedBy);
  setText('docCargoElab', docMeta.preparedRole);
  setText('docRevisado', docMeta.reviewedBy);
  setText('docCargoRev', docMeta.reviewedRole);
  setText('docAprobado', docMeta.approvedBy);
  setText('docCargoApr', docMeta.approvedRole);
  renderEmptyStateHint(orgTree);

  const pages = paginateTree(orgTree);
  const pageCount = Math.max(1, pages.length);
  setText('docPageTotal', `1 de ${pageCount}`);
  setText(
    'pageIndicator',
    pageCount === 1
      ? 'El organigrama ocupa 1 página A4'
      : `El organigrama ocupa ${pageCount} páginas A4`,
  );
  renderVersionTable(docMeta);
  document.querySelectorAll('#a4Pages .a4-sheet-extra').forEach((el) => el.remove());

  const baseSheet = document.getElementById('a4Sheet');
  baseSheet?.classList.toggle('a4-page-break', pageCount > 1);
  renderSliceSvg(document.getElementById('orgSvg'), pages[0], selectedNodeId, theme, collapsedNodeIds);

  const container = document.getElementById('a4Pages') ?? baseSheet?.parentElement ?? null;
  if (baseSheet && container && pageCount > 1) {
    renderExtraSheets(baseSheet, container, pages, selectedNodeId, theme, collapsedNodeIds);
  }
}
