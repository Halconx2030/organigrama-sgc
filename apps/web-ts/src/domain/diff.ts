import type { OrgNode } from './types.ts';

const DIFF_FIELDS = ['title', 'style', 'type', 'holder', 'positions', 'vacancies'] as const;

export interface DiffNode {
  readonly id: string;
  readonly title: string;
  readonly parentId: string | null;
}

export interface MovedNode {
  readonly id: string;
  readonly fromParent: string | null;
  readonly toParent: string | null;
}

export interface UpdatedNode {
  readonly id: string;
  readonly fields: readonly string[];
}

export interface TreeDiff {
  readonly added: readonly DiffNode[];
  readonly removed: readonly DiffNode[];
  readonly moved: readonly MovedNode[];
  readonly updated: readonly UpdatedNode[];
}

interface FlatEntry {
  readonly node: OrgNode;
  readonly parentId: string | null;
}

function flatten(tree: OrgNode, parentId: string | null): FlatEntry[] {
  const entries: FlatEntry[] = [{ node: tree, parentId }];
  for (const child of tree.children) {
    entries.push(...flatten(child, tree.id));
  }
  return entries;
}

function nodeField(node: OrgNode, field: (typeof DIFF_FIELDS)[number]): string | number | null {
  const value = node[field];
  return value === undefined ? null : value;
}

/**
 * Compara dos árboles por ID y devuelve altas, bajas, movimientos y campos modificados.
 */
export function diffTrees(before: OrgNode, after: OrgNode): TreeDiff {
  const beforeFlat = flatten(before, null);
  const afterFlat = flatten(after, null);
  const beforeIndex = new Map(beforeFlat.map((entry) => [entry.node.id, entry]));
  const afterIds = new Set(afterFlat.map((entry) => entry.node.id));

  const added: DiffNode[] = afterFlat
    .filter((entry) => !beforeIndex.has(entry.node.id))
    .map((entry) => ({ id: entry.node.id, title: entry.node.title, parentId: entry.parentId }));
  const removed: DiffNode[] = beforeFlat
    .filter((entry) => !afterIds.has(entry.node.id))
    .map((entry) => ({ id: entry.node.id, title: entry.node.title, parentId: entry.parentId }));

  const moved: MovedNode[] = [];
  const updated: UpdatedNode[] = [];
  for (const entry of afterFlat) {
    const previous = beforeIndex.get(entry.node.id);
    if (!previous) continue;
    if (previous.parentId !== entry.parentId) {
      moved.push({
        id: entry.node.id,
        fromParent: previous.parentId,
        toParent: entry.parentId,
      });
    }
    const fields = DIFF_FIELDS.filter(
      (field) => nodeField(previous.node, field) !== nodeField(entry.node, field),
    );
    if (fields.length > 0) {
      updated.push({ id: entry.node.id, fields });
    }
  }

  return { added, removed, moved, updated };
}
