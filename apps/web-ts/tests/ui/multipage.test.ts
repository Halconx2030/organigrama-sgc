import { afterEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import { DEFAULT_COMPANY_THEME, DEFAULT_META, DEFAULT_ORG_DATA, type OrgNode } from '../../src/domain/index.ts';
import { buildPagedOrgChartSvgParts, paginateTree } from '../../src/layout/index.ts';
import { ZoomController, renderA4Sheet } from '../../src/ui/index.ts';

const largeTree = goldenTrees.largeTree41 as OrgNode;

function loadIndexHtml(): void {
  document.documentElement.innerHTML = INDEX_HTML;
}

describe('layout/paged-svg', () => {
  it('devuelve una página vacía válida y delega en una sola raíz', () => {
    const empty = buildPagedOrgChartSvgParts([], { theme: DEFAULT_COMPANY_THEME });
    expect(empty.viewBox).toEqual({ x: 0, y: 0, width: 900, height: 420 });
    expect(empty.innerSvg).toBe('');

    const single = buildPagedOrgChartSvgParts([DEFAULT_ORG_DATA], {
      selectedNodeId: 'root',
      theme: DEFAULT_COMPANY_THEME,
    });
    expect(single.innerSvg).toContain('GERENTE GENERAL');
    expect(single.innerSvg).toContain('selection-ring');
  });

  it('compone varias raíces en un mismo SVG con grupos desplazados y viewBox unión', () => {
    const secondRoot: OrgNode = {
      id: 'root-2',
      title: 'SEGUNDA GERENCIA',
      style: 'soft',
      type: 'line',
      children: [],
    };
    const multi = buildPagedOrgChartSvgParts([DEFAULT_ORG_DATA, secondRoot], {
      selectedNodeId: null,
      theme: DEFAULT_COMPANY_THEME,
    });
    expect(multi.innerSvg).toContain('data-page-root="1"');
    expect(multi.innerSvg).toContain('data-page-root="2"');
    expect(multi.innerSvg).toContain('translate(');
    expect(multi.viewBox.width).toBeGreaterThan(900);
    expect(multi.viewBox.x).toBe(0);

    const standalone = buildPagedOrgChartSvgParts([DEFAULT_ORG_DATA, secondRoot], {
      selectedNodeId: 'root',
      standalone: true,
    });
    expect(standalone.innerSvg).not.toContain('selection-ring');
  });
});

describe('ui/multipage-render', () => {
  const controllers: ZoomController[] = [];

  afterEach(() => {
    for (const controller of controllers.splice(0)) controller.destroy();
    vi.restoreAllMocks();
  });

  it('renderiza una hoja A4 por página, numera PÁGINA y elimina páginas extra al reducir', () => {
    loadIndexHtml();
    const expectedPages = paginateTree(largeTree);
    expect(expectedPages.length).toBeGreaterThan(1);

    renderA4Sheet(largeTree, DEFAULT_META, 'root', DEFAULT_COMPANY_THEME);
    const container = document.getElementById('a4Pages') as HTMLElement;
    const base = document.getElementById('a4Sheet') as HTMLElement;
    const sheets = container.querySelectorAll<HTMLElement>('.a4-sheet');
    expect(sheets).toHaveLength(expectedPages.length);
    expect(base.classList.contains('a4-page-break')).toBe(true);
    expect(document.getElementById('docPageTotal')?.textContent).toBe(`1 de ${expectedPages.length}`);
    expect(document.getElementById('orgSvg')?.innerHTML).toContain('node-group');

    const extras = container.querySelectorAll<HTMLElement>('.a4-sheet-extra');
    expect(extras).toHaveLength(expectedPages.length - 1);
    extras.forEach((extra, index) => {
      expect(extra.id).toBe('');
      // Los IDs del encabezado/pie clonados se eliminan; el SVG conserva solo sus defs internas.
      const duplicatedHeaderIds = Array.from(extra.querySelectorAll('[id]')).filter(
        (el) => !el.closest('svg'),
      );
      expect(duplicatedHeaderIds).toHaveLength(0);
      expect(extra.classList.contains('a4-page-break')).toBe(index < extras.length - 1);
      expect(extra.querySelector('.doc-page-total')?.textContent).toBe(
        `${index + 2} de ${expectedPages.length}`,
      );
      const svg = extra.querySelector('svg');
      expect(svg?.getAttribute('viewBox')).toBeTruthy();
      expect(svg?.innerHTML).toContain('node-group');
      expect(extra.querySelector('.a4-sheet-footer')).not.toBeNull();
    });
    expect(extras[extras.length - 1]?.classList.contains('a4-page-break')).toBe(false);

    renderA4Sheet(DEFAULT_ORG_DATA, DEFAULT_META, 'root', DEFAULT_COMPANY_THEME);
    expect(container.querySelectorAll('.a4-sheet-extra')).toHaveLength(0);
    expect(container.querySelectorAll('.a4-sheet')).toHaveLength(1);
    expect(base.classList.contains('a4-page-break')).toBe(false);
    expect(document.getElementById('docPageTotal')?.textContent).toBe('1 de 1');
  });

  it('escala con zoom todas las hojas de la vista multipágina', () => {
    loadIndexHtml();
    renderA4Sheet(largeTree, DEFAULT_META, 'root', DEFAULT_COMPANY_THEME);
    const zoom = new ZoomController();
    zoom.bindEvents();
    controllers.push(zoom);

    document.getElementById('btnZoomIn')?.click();
    const sheets = Array.from(document.querySelectorAll<HTMLElement>('.a4-sheet'));
    expect(sheets.length).toBeGreaterThan(1);
    for (const sheet of sheets) {
      expect(sheet.style.transform).toBe('scale(1.1)');
      expect(sheet.style.marginLeft).not.toBe('');
      expect(sheet.style.marginBottom).not.toBe('');
    }
  });

  it('tolera la ausencia del contenedor de páginas y del SVG', () => {
    loadIndexHtml();
    document.getElementById('a4Pages')?.remove();
    document.getElementById('orgSvg')?.remove();
    expect(() =>
      renderA4Sheet(largeTree, DEFAULT_META, 'root', DEFAULT_COMPANY_THEME),
    ).not.toThrow();
  });
});
