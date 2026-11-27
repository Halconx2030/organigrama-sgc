import type {
  NodeLookupResult,
  NodeStyle,
  OrgNode,
  RelationType,
  TreeOperationResult,
} from './types.ts';

/**
 * Busca un nodo y su padre inmediato dentro del árbol jerárquico.
 */
export function findNodeAndParent(
  id: string,
  current: OrgNode,
  parent: OrgNode | null = null,
): NodeLookupResult | null {
  if (current.id === id) {
    return { node: current, parent };
  }
  for (const child of current.children) {
    const found = findNodeAndParent(id, child, current);
    if (found) return found;
  }
  return null;
}

/**
 * Verifica si targetId es descendiente directo o indirecto de ancestorNode.
 */
export function isDescendant(ancestorNode: OrgNode, targetId: string): boolean {
  for (const child of ancestorNode.children) {
    if (child.id === targetId || isDescendant(child, targetId)) {
      return true;
    }
  }
  return false;
}

function mapTree(node: OrgNode, mapper: (current: OrgNode) => OrgNode): OrgNode {
  const updatedChildren = node.children.map((child) => mapTree(child, mapper));
  return mapper({ ...node, children: updatedChildren });
}

function removeNodeRecursive(node: OrgNode, targetId: string): OrgNode {
  const remaining = node.children
    .filter((child) => child.id !== targetId)
    .map((child) => removeNodeRecursive(child, targetId));
  return { ...node, children: remaining };
}

/**
 * Reordena un nodo entre sus hermanos del mismo tipo (line o staff) sin mutar el árbol original.
 */
export function moveSibling(tree: OrgNode, nodeId: string, direction: -1 | 1): TreeOperationResult {
  const found = findNodeAndParent(nodeId, tree);
  if (!found || !found.parent) {
    return { ok: false, reason: 'El nodo raíz no puede reordenarse.' };
  }

  const siblings = [...found.parent.children];
  const matchingIndices: number[] = [];
  siblings.forEach((child, idx) => {
    if (child.type === found.node.type) {
      matchingIndices.push(idx);
    }
  });

  const currentPos = matchingIndices.indexOf(siblings.findIndex((c) => c.id === nodeId));
  const targetPos = currentPos + direction;
  const fromIndex = matchingIndices[currentPos];
  const toIndex = matchingIndices[targetPos];
  if (fromIndex === undefined || toIndex === undefined) {
    return { ok: false, reason: 'El cargo ya se encuentra en el extremo de su grupo.' };
  }

  const temp = siblings[fromIndex];
  const swapTarget = siblings[toIndex];
  if (!temp || !swapTarget) {
    return { ok: false, reason: 'No se pudo resolver el intercambio entre hermanos.' };
  }
  siblings[fromIndex] = swapTarget;
  siblings[toIndex] = temp;

  const parentId = found.parent.id;
  const nextTree = mapTree(tree, (current) =>
    current.id === parentId ? { ...current, children: siblings } : current,
  );
  return { ok: true, tree: nextTree, affectedNodeId: nodeId };
}

/**
 * Reasigna un nodo a un nuevo superior directo validando ciclos y restricciones staff.
 */
export function reparentNode(tree: OrgNode, nodeId: string, newParentId: string): TreeOperationResult {
  const source = findNodeAndParent(nodeId, tree);
  const target = findNodeAndParent(newParentId, tree);
  if (!source || !source.parent || !target) {
    return { ok: false, reason: 'Origen o destino inválido para reasignación.' };
  }
  if (target.node.id === source.parent.id) {
    return { ok: false, reason: 'El cargo ya depende de ese superior.' };
  }
  if (target.node.type === 'staff') {
    return { ok: false, reason: 'Un cargo Staff Lateral no puede tener subordinados.' };
  }
  if (target.node.id === source.node.id || isDescendant(source.node, target.node.id)) {
    return { ok: false, reason: 'No se puede mover un cargo dentro de su propia rama.' };
  }

  const detachedTree = removeNodeRecursive(tree, nodeId);
  const nextTree = mapTree(detachedTree, (current) =>
    current.id === newParentId
      ? { ...current, children: [...current.children, source.node] }
      : current,
  );
  return { ok: true, tree: nextTree, affectedNodeId: nodeId };
}

/**
 * Agrega un nuevo cargo dependiente (línea o staff) bajo el nodo indicado.
 */
export function addChildNode(
  tree: OrgNode,
  parentId: string,
  relationType: RelationType,
  customId?: string,
): TreeOperationResult {
  const found = findNodeAndParent(parentId, tree);
  if (!found) {
    return { ok: false, reason: 'No se encontró el cargo superior.' };
  }
  if (found.node.type === 'staff') {
    return { ok: false, reason: 'Selecciona un cargo de línea principal para agregar dependencias.' };
  }

  const newId = customId ?? `node-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const newNode: OrgNode = {
    id: newId,
    title: relationType === 'staff' ? 'ASISTENTE / ANALISTA' : 'NUEVA ÁREA / CARGO',
    style: 'highlight',
    type: relationType,
    children: [],
  };

  const nextTree = mapTree(tree, (current) =>
    current.id === parentId ? { ...current, children: [...current.children, newNode] } : current,
  );
  return { ok: true, tree: nextTree, affectedNodeId: newId };
}

/**
 * Elimina un nodo no raíz junto con toda su rama dependiente.
 */
export function deleteNode(tree: OrgNode, nodeId: string): TreeOperationResult {
  const found = findNodeAndParent(nodeId, tree);
  if (!found || !found.parent) {
    return { ok: false, reason: 'No se puede eliminar la Gerencia General.' };
  }
  const nextTree = removeNodeRecursive(tree, nodeId);
  return { ok: true, tree: nextTree, affectedNodeId: found.parent.id };
}

export interface NodePatch {
  readonly title?: string;
  readonly style?: NodeStyle;
  readonly type?: RelationType;
}

/**
 * Actualiza propiedades de un nodo respetando la restricción de que un cargo staff no tenga hijos.
 */
export function updateNode(tree: OrgNode, nodeId: string, patch: NodePatch): TreeOperationResult {
  const found = findNodeAndParent(nodeId, tree);
  if (!found) {
    return { ok: false, reason: 'Cargo no encontrado.' };
  }
  if (patch.type === 'staff') {
    if (!found.parent) {
      return { ok: false, reason: 'El nodo raíz debe permanecer como línea principal.' };
    }
    if (found.node.children.length > 0) {
      return { ok: false, reason: 'Un cargo Staff lateral no puede tener sub-áreas dependientes.' };
    }
  }

  const nextTitle = patch.title !== undefined ? patch.title || 'SIN NOMBRE' : found.node.title;
  const nextStyle = patch.style ?? found.node.style;
  const nextType = patch.type ?? found.node.type;

  const nextTree = mapTree(tree, (current) =>
    current.id === nodeId
      ? { ...current, title: nextTitle, style: nextStyle, type: nextType }
      : current,
  );
  return { ok: true, tree: nextTree, affectedNodeId: nodeId };
}
