import type { OrgNode } from './types.ts';

function defaultNodeId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `node-${uuid.replace(/-/g, '').slice(0, 10)}`;
  return `node-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Copia un árbol profundo preservando todos los campos y regenerando un ID único por nodo.
 */
export function cloneTreeWithNewIds(
  tree: OrgNode,
  makeId: () => string = defaultNodeId,
): OrgNode {
  const seen = new Set<string>();
  const nextId = (): string => {
    let candidate = makeId();
    while (seen.has(candidate)) candidate = makeId();
    seen.add(candidate);
    return candidate;
  };

  const clone = (node: OrgNode): OrgNode => ({
    ...node,
    id: nextId(),
    children: node.children.map(clone),
  });

  return clone(tree);
}
