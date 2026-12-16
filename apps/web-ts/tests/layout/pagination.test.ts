// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import { DEFAULT_ORG_DATA, type OrgNode } from '../../src/domain/index.ts';
import {
  DEFAULT_PAGE_CAPACITY,
  computeSubtreeMetrics,
  paginateTree,
  type PageCapacity,
} from '../../src/layout/index.ts';

function collectIds(node: OrgNode, acc: string[] = []): string[] {
  acc.push(node.id);
  for (const child of node.children) collectIds(child, acc);
  return acc;
}

function pageIds(roots: readonly OrgNode[]): string[] {
  return roots.flatMap((root) => collectIds(root));
}

describe('layout/pagination', () => {
  it('mantiene el árbol pequeño en una sola página con la raíz original', () => {
    const pages = paginateTree(DEFAULT_ORG_DATA);
    expect(pages).toHaveLength(1);
    expect(pages[0]?.pageNumber).toBe(1);
    expect(pages[0]?.roots).toHaveLength(1);
    expect(pages[0]?.roots[0] === DEFAULT_ORG_DATA).toBe(true);
    expect(DEFAULT_PAGE_CAPACITY).toEqual({ maxWidth: 1600, maxHeight: 900 });
  });

  it('divide el árbol grande de 41 nodos en al menos dos páginas sin perder ni duplicar IDs', () => {
    const large = goldenTrees.largeTree41 as OrgNode;
    const originalIds = collectIds(large);
    expect(originalIds).toHaveLength(41);

    const pages = paginateTree(large);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(pages.map((page) => page.pageNumber)).toEqual(
      pages.map((_, index) => index + 1),
    );

    const ids = pages.flatMap((page) => pageIds(page.roots));
    expect(ids).toHaveLength(originalIds.length);
    expect(new Set(ids).size).toBe(originalIds.length);
    expect([...ids].sort()).toEqual([...originalIds].sort());

    const repeated = paginateTree(large);
    expect(repeated).toEqual(pages);
  });

  it('respeta una capacidad personalizada y subdivide por hijos de línea', () => {
    const capacity: PageCapacity = { maxWidth: 420, maxHeight: 140 };
    const pages = paginateTree(DEFAULT_ORG_DATA, capacity);
    expect(pages.length).toBeGreaterThanOrEqual(2);

    const originalIds = collectIds(DEFAULT_ORG_DATA);
    const ids = pages.flatMap((page) => pageIds(page.roots));
    expect(ids).toHaveLength(originalIds.length);
    expect([...ids].sort()).toEqual([...originalIds].sort());

    pages.forEach((page) => {
      const metrics = page.roots.map((root) => computeSubtreeMetrics(root));
      const sumWidth = metrics.reduce((total, item) => total + item.subtreeWidth, 0);
      const combinedWidth = sumWidth + 16 * 16 * Math.max(page.roots.length - 1, 0);
      const combinedHeight = Math.max(...metrics.map((item) => item.verticalSpan));
      const hasSingleFallback = page.roots.length === 1 && metrics[0]!.subtreeWidth > capacity.maxWidth;
      if (!hasSingleFallback) {
        expect(combinedWidth).toBeLessThanOrEqual(capacity.maxWidth);
        expect(combinedHeight).toBeLessThanOrEqual(capacity.maxHeight);
      }
    });
  });

  it('conserva hijos staff al crear la copia del padre y aplica fallback en nodos mínimos', () => {
    const tree: OrgNode = {
      id: 'root',
      title: 'GERENTE',
      style: 'primary',
      type: 'line',
      children: [
        { id: 'staff', title: 'ASESOR', style: 'soft', type: 'staff', children: [] },
        {
          id: 'line-a',
          title: 'ÁREA A',
          style: 'primary',
          type: 'line',
          children: [
            { id: 'line-a1', title: 'EQUIPO A1', style: 'soft', type: 'line', children: [] },
          ],
        },
      ],
    };

    const pages = paginateTree(tree, { maxWidth: 150, maxHeight: 130 });
    const allIds = pages.flatMap((page) => pageIds(page.roots));
    expect([...allIds].sort()).toEqual([...collectIds(tree)].sort());

    const rootCopy = pages[0]?.roots[0];
    expect(rootCopy?.id).toBe('root');
    expect(rootCopy?.children.map((child) => child.id)).toEqual(['staff']);
    expect(rootCopy?.title).toBe('GERENTE');
    expect(rootCopy?.style).toBe('primary');
    expect(rootCopy?.type).toBe('line');

    // Con una capacidad mínima se subdivide recursivamente hasta los hijos hoja.
    const tiny = paginateTree(tree, { maxWidth: 5, maxHeight: 5 });
    expect(tiny.map((page) => page.roots.map((root) => root.id))).toEqual([
      ['root'],
      ['line-a'],
      ['line-a1'],
    ]);
    expect(tiny[0]?.roots[0]?.children.map((child) => child.id)).toEqual(['staff']);
    expect(tiny[1]?.roots[0]?.children).toEqual([]);
  });

  it('acepta un nodo hoja único como página de fallback', () => {
    const leaf: OrgNode = {
      id: 'leaf',
      title: 'ÚNICO',
      style: 'soft',
      type: 'line',
      children: [],
    };
    const pages = paginateTree(leaf, { maxWidth: 1, maxHeight: 1 });
    expect(pages).toEqual([{ pageNumber: 1, roots: [leaf] }]);
  });

  it('incluye reglas CSS de salto de página para impresión', () => {
    const css = readFileSync(new URL('../../src/styles/main.css', import.meta.url), 'utf8');
    expect(css).toContain('@media print');
    expect(css).toContain('break-after: page');
    expect(css).toContain('page-break-after: always');
    expect(css).toContain('.a4-page-break');
  });
});
