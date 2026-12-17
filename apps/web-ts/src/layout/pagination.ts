import type { OrgNode } from '../domain/index.ts';
import { H_GAP } from './constants.ts';
import { computeSubtreeMetrics, type SubtreeMetrics } from './metrics.ts';

export interface PageCapacity {
  readonly maxWidth: number;
  readonly maxHeight: number;
}

export const DEFAULT_PAGE_CAPACITY: PageCapacity = { maxWidth: 1600, maxHeight: 900 };

export interface PageSlice {
  readonly pageNumber: number;
  readonly roots: readonly OrgNode[];
}

function fitsInPage(node: OrgNode, capacity: PageCapacity): boolean {
  const metrics = computeSubtreeMetrics(node);
  return metrics.subtreeWidth <= capacity.maxWidth && metrics.verticalSpan <= capacity.maxHeight;
}

function splitNode(node: OrgNode, capacity: PageCapacity): OrgNode[] {
  if (fitsInPage(node, capacity)) return [node];

  const lineChildren = node.children.filter((child) => child.type !== 'staff');
  if (lineChildren.length === 0) {
    // Un único nodo que excede la capacidad se conserva como fallback en su propia página.
    return [node];
  }

  const staffChildren = node.children.filter((child) => child.type === 'staff');
  const parentCopy: OrgNode = {
    id: node.id,
    title: node.title,
    style: node.style,
    type: node.type,
    ...(node.holder !== undefined ? { holder: node.holder } : {}),
    ...(node.positions !== undefined ? { positions: node.positions } : {}),
    ...(node.vacancies !== undefined ? { vacancies: node.vacancies } : {}),
    ...(node.position !== undefined ? { position: node.position } : {}),
    children: staffChildren,
  };

  const chunks: OrgNode[] = [parentCopy];
  for (const child of lineChildren) {
    chunks.push(...splitNode(child, capacity));
  }
  return chunks;
}

function combinedWidth(chunks: readonly SubtreeMetrics[], candidate: SubtreeMetrics): number {
  const sum = chunks.reduce((total, item) => total + item.subtreeWidth, candidate.subtreeWidth);
  // Separación amplia entre subárboles compuestos (idéntica al stack Python).
  const gaps = H_GAP * 16 * chunks.length;
  return sum + gaps;
}

function combinedHeight(chunks: readonly SubtreeMetrics[], candidate: SubtreeMetrics): number {
  return chunks.reduce((max, item) => Math.max(max, item.verticalSpan), candidate.verticalSpan);
}

/**
 * Divide un organigrama en páginas A4 deterministas preservando todos los nodos.
 * Paridad exacta con `sgc_orgchart.layout.pagination.paginate_tree`.
 */
export function paginateTree(
  tree: OrgNode,
  capacity: PageCapacity = DEFAULT_PAGE_CAPACITY,
): PageSlice[] {
  const chunks = splitNode(tree, capacity);
  const pages: OrgNode[][] = [];
  let currentPage: OrgNode[] = [];
  let currentMetrics: SubtreeMetrics[] = [];

  for (const chunk of chunks) {
    const metrics = computeSubtreeMetrics(chunk);
    if (currentPage.length > 0) {
      const nextWidth = combinedWidth(currentMetrics, metrics);
      const nextHeight = combinedHeight(currentMetrics, metrics);
      if (nextWidth > capacity.maxWidth || nextHeight > capacity.maxHeight) {
        pages.push(currentPage);
        currentPage = [];
        currentMetrics = [];
      }
    }
    currentPage.push(chunk);
    currentMetrics.push(metrics);
  }

  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  return pages.map((roots, index) => ({
    pageNumber: index + 1,
    roots,
  }));
}
