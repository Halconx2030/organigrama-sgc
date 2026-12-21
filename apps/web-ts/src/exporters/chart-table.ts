import type { NodeStyle, OrgNode, RelationType } from '../domain/index.ts';
import { normalizeTree } from '../domain/index.ts';

export const CHART_TABLE_HEADERS = [
  'id',
  'parent_id',
  'title',
  'type',
  'style',
  'level',
  'holder',
  'positions',
  'vacancies',
] as const;

const VALID_STYLES: ReadonlySet<string> = new Set(['primary', 'highlight', 'soft']);

function cleanCell(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  return '';
}

/**
 * Convierte el organigrama en filas tabulares en orden pre-order (sin cabecera).
 * `level` es el nivel jerárquico 0-based y la raíz lleva `parent_id` vacío.
 */
export function flattenTreeRows(orgTree: OrgNode): string[][] {
  const rows: string[][] = [];
  const visit = (node: OrgNode, parentId: string, level: number): void => {
    rows.push([
      node.id,
      parentId,
      node.title,
      node.type,
      node.style,
      String(level),
      node.holder ?? '',
      node.positions === undefined ? '' : String(node.positions),
      node.vacancies === undefined ? '' : String(node.vacancies),
    ]);
    for (const child of node.children) visit(child, node.id, level + 1);
  };
  visit(orgTree, '', 0);
  return rows;
}

function findHeaderIndex(rows: readonly (readonly string[])[]): number {
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const normalized = (rows[i] ?? []).map((cell) => cleanCell(cell).toLowerCase());
    if (normalized.includes('title') && normalized.some((cell) => cell === 'parent_id' || cell === 'parent')) {
      return i;
    }
  }
  return 0;
}

interface FlatNode {
  id: string;
  parentId: string;
  title: string;
  type: RelationType;
  style: NodeStyle;
  holder?: string;
  positions?: number;
  vacancies?: number;
}

interface ColumnIndexes {
  id: number;
  title: number;
  parent: number;
  type: number;
  style: number;
  holder: number;
  positions: number;
  vacancies: number;
}

function resolveColumnIndexes(header: readonly string[]): ColumnIndexes {
  const normalized = header.map((cell) => cleanCell(cell).toLowerCase());
  const parentIndex = normalized.indexOf('parent_id');
  return {
    id: normalized.indexOf('id'),
    title: normalized.indexOf('title'),
    parent: parentIndex >= 0 ? parentIndex : normalized.indexOf('parent'),
    type: normalized.indexOf('type'),
    style: normalized.indexOf('style'),
    holder: normalized.indexOf('holder'),
    positions: normalized.indexOf('positions'),
    vacancies: normalized.indexOf('vacancies'),
  };
}

function parseNonNegativeInt(value: string): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0) return undefined;
  return parsed;
}

function rowCell(row: readonly string[], index: number): string {
  return index >= 0 ? cleanCell(row[index]) : '';
}

function parseNodeRow(
  row: readonly string[],
  columns: ColumnIndexes,
  fallbackId: number,
): FlatNode | null {
  if (!row.some((cell) => cleanCell(cell) !== '')) return null;
  const rawId = rowCell(row, columns.id);
  const rawTitle = rowCell(row, columns.title);
  if (!rawId && !rawTitle) return null;
  const rawStyle = rowCell(row, columns.style).toLowerCase();
  const flat: FlatNode = {
    id: rawId || `node-${fallbackId}`,
    parentId: rowCell(row, columns.parent),
    title: rawTitle || 'SIN NOMBRE',
    type: rowCell(row, columns.type).toLowerCase() === 'staff' ? 'staff' : 'line',
    style: VALID_STYLES.has(rawStyle) ? (rawStyle as NodeStyle) : 'primary',
  };
  const holder = rowCell(row, columns.holder);
  if (holder) flat.holder = holder;
  const positions = parseNonNegativeInt(rowCell(row, columns.positions));
  if (positions !== undefined) flat.positions = positions;
  const vacancies = parseNonNegativeInt(rowCell(row, columns.vacancies));
  if (vacancies !== undefined) flat.vacancies = vacancies;
  return flat;
}

function toFlatNodes(rows: readonly (readonly string[])[]): FlatNode[] {
  if (rows.length === 0) return [];
  const headerIndex = findHeaderIndex(rows);
  const columns = resolveColumnIndexes(rows[headerIndex] ?? []);
  const result: FlatNode[] = [];
  for (let i = headerIndex + 1; i < rows.length; i++) {
    const flat = parseNodeRow(rows[i] ?? [], columns, result.length + 1);
    if (flat) result.push(flat);
  }
  return result;
}

interface PlainNode {
  id: string;
  title: string;
  type: RelationType;
  style: NodeStyle;
  holder?: string;
  positions?: number;
  vacancies?: number;
  children: PlainNode[];
}

function uniqueNodes(nodes: readonly FlatNode[]): { list: FlatNode[]; byId: Map<string, FlatNode> } {
  const byId = new Map<string, FlatNode>();
  const list: FlatNode[] = [];
  for (const node of nodes) {
    if (byId.has(node.id)) continue;
    byId.set(node.id, node);
    list.push(node);
  }
  return { list, byId };
}

function groupChildren(
  nodes: readonly FlatNode[],
  byId: ReadonlyMap<string, FlatNode>,
): Map<string, FlatNode[]> {
  const grouped = new Map<string, FlatNode[]>();
  for (const node of nodes) {
    if (!node.parentId || node.parentId === node.id || !byId.has(node.parentId)) continue;
    const list = grouped.get(node.parentId) ?? [];
    list.push(node);
    grouped.set(node.parentId, list);
  }
  return grouped;
}

function findRootCandidate(
  nodes: readonly FlatNode[],
  byId: ReadonlyMap<string, FlatNode>,
): FlatNode | undefined {
  return (
    nodes.find(
      (node) => !node.parentId || node.parentId === node.id || !byId.has(node.parentId),
    ) ?? nodes[0]
  );
}

function toPlainNode(node: FlatNode): PlainNode {
  const plain: PlainNode = {
    id: node.id,
    title: node.title,
    type: node.type,
    style: node.style,
    children: [],
  };
  if (node.holder !== undefined) plain.holder = node.holder;
  if (node.positions !== undefined) plain.positions = node.positions;
  if (node.vacancies !== undefined) plain.vacancies = node.vacancies;
  return plain;
}

function buildPlainTree(
  root: FlatNode,
  childrenByParent: ReadonlyMap<string, FlatNode[]>,
  visited: Set<string>,
): PlainNode {
  visited.add(root.id);
  const plain = toPlainNode(root);
  for (const child of childrenByParent.get(root.id) ?? []) {
    if (visited.has(child.id)) continue;
    plain.children.push(buildPlainTree(child, childrenByParent, visited));
  }
  return plain;
}

/**
 * Reconstruye un árbol desde filas tabulares (cabecera + datos). Devuelve `null`
 * si no hay filas válidas o el árbol normalizado no es válido.
 */
export function chartFromTableRows(rows: readonly (readonly string[])[]): OrgNode | null {
  const flatNodes = toFlatNodes(rows);
  if (flatNodes.length === 0) return null;
  const { list, byId } = uniqueNodes(flatNodes);
  const childrenByParent = groupChildren(list, byId);
  const rootCandidate = findRootCandidate(list, byId);
  if (!rootCandidate) return null;
  const visited = new Set<string>();
  const root = buildPlainTree(rootCandidate, childrenByParent, visited);
  // Nodos en ciclos cerrados o desconectados se incorporan como hijos directos de la raíz.
  for (const node of list) {
    if (!visited.has(node.id)) root.children.push(buildPlainTree(node, childrenByParent, visited));
  }
  return normalizeTree(root);
}
