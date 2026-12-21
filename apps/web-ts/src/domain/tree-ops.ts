import { cloneTreeWithNewIds } from './clone.ts';
import type {
  NodeLookupResult,
  NodePosition,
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
  const cleanNode = clearNodePositions(source.node);
  const nextTree = mapTree(detachedTree, (current) =>
    current.id === newParentId
      ? { ...current, children: [...current.children, cleanNode] }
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

/**
 * Duplica un nodo no raíz con toda su rama, generando IDs nuevos y ubicando la copia
 * inmediatamente después del original entre sus hermanos.
 */
export function duplicateBranch(tree: OrgNode, nodeId: string): TreeOperationResult {
  const found = findNodeAndParent(nodeId, tree);
  if (!found || !found.parent) {
    return { ok: false, reason: 'La Gerencia General no puede duplicarse.' };
  }

  const existingIds = new Set<string>();
  const collectIds = (node: OrgNode): void => {
    existingIds.add(node.id);
    node.children.forEach(collectIds);
  };
  collectIds(tree);

  const clonedBranch = clearNodePositions(
    cloneTreeWithNewIds(found.node, () => {
      let candidate = '';
      do {
        candidate = `node-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      } while (existingIds.has(candidate));
      existingIds.add(candidate);
      return candidate;
    }),
  );

  const parentId = found.parent.id;
  const insertIndex = found.parent.children.findIndex((child) => child.id === nodeId) + 1;
  const nextTree = mapTree(tree, (current) => {
    if (current.id !== parentId) return current;
    const siblings = [...current.children];
    siblings.splice(insertIndex, 0, clonedBranch);
    return { ...current, children: siblings };
  });
  return { ok: true, tree: nextTree, affectedNodeId: clonedBranch.id };
}

function roundPositionCoordinate(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Quita las posiciones manuales de todo un subárbol para que vuelva al layout automático.
 */
export function clearNodePositions(node: OrgNode): OrgNode {
  return mapTree(node, (current) => {
    if (current.position === undefined) return current;
    const rest = { ...current };
    delete rest.position;
    return rest;
  });
}

/**
 * Fija una posición manual (centro X y borde superior Y) para un nodo del organigrama.
 */
export function setNodePosition(
  tree: OrgNode,
  nodeId: string,
  position: NodePosition | null,
): TreeOperationResult {
  const found = findNodeAndParent(nodeId, tree);
  if (!found) {
    return { ok: false, reason: 'Cargo no encontrado.' };
  }
  if (position === null) {
    const cleanTree = mapTree(tree, (current) => {
      if (current.id !== nodeId || current.position === undefined) return current;
      const rest = { ...current };
      delete rest.position;
      return rest;
    });
    return { ok: true, tree: cleanTree, affectedNodeId: nodeId };
  }
  if (
    typeof position.x !== 'number' ||
    typeof position.y !== 'number' ||
    !Number.isFinite(position.x) ||
    !Number.isFinite(position.y)
  ) {
    return { ok: false, reason: 'La posición debe tener coordenadas numéricas finitas.' };
  }
  const nextPosition: NodePosition = {
    x: roundPositionCoordinate(position.x),
    y: roundPositionCoordinate(position.y),
  };
  const nextNode: OrgNode = { ...found.node, position: nextPosition };
  const nextTree = mapTree(tree, (current) => (current.id === nodeId ? nextNode : current));
  return { ok: true, tree: nextTree, affectedNodeId: nodeId };
}

/**
 * Elimina todas las posiciones manuales del árbol para restablecer el auto-layout.
 */
export function clearAllNodePositions(tree: OrgNode): OrgNode {
  return clearNodePositions(tree);
}

/**
 * Indica si algún nodo del árbol conserva una posición manual.
 */
export function treeHasManualPositions(node: OrgNode): boolean {
  if (node.position !== undefined) return true;
  return node.children.some((child) => treeHasManualPositions(child));
}

export interface NodePatch {
  readonly title?: string;
  readonly style?: NodeStyle;
  readonly type?: RelationType;
  readonly holder?: string | null;
  readonly positions?: number | null;
  readonly vacancies?: number | null;
}

type PatchResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: string };

function resolveHolderPatch(
  patch: NodePatch,
  current: string | undefined,
): PatchResult<string | undefined> {
  if (!('holder' in patch)) return { ok: true, value: current };
  if (patch.holder === null || patch.holder === undefined) return { ok: true, value: undefined };
  const clean = patch.holder.trim();
  if (clean.length > 120) {
    return { ok: false, reason: 'El titular no puede superar 120 caracteres.' };
  }
  return { ok: true, value: clean || undefined };
}

function resolveIntPatch(
  value: number | null | undefined,
  current: number | undefined,
  errorReason: string,
): PatchResult<number | undefined> {
  if (value === null || value === undefined) return { ok: true, value: undefined };
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    return { ok: false, reason: errorReason };
  }
  return { ok: true, value: value === current ? current : value };
}

function buildPatchedNode(
  node: OrgNode,
  fields: { title: string; style: NodeStyle; type: RelationType },
  staffing: {
    holder: string | undefined;
    positions: number | undefined;
    vacancies: number | undefined;
  },
): OrgNode {
  return {
    id: node.id,
    title: fields.title,
    style: fields.style,
    type: fields.type,
    ...(staffing.holder !== undefined ? { holder: staffing.holder } : {}),
    ...(staffing.positions !== undefined ? { positions: staffing.positions } : {}),
    ...(staffing.vacancies !== undefined ? { vacancies: staffing.vacancies } : {}),
    ...(node.position !== undefined ? { position: node.position } : {}),
    children: node.children,
  };
}

interface StaffingPatchValues {
  readonly holder: string | undefined;
  readonly positions: number | undefined;
  readonly vacancies: number | undefined;
}

function resolveStaffingPatch(node: OrgNode, patch: NodePatch): PatchResult<StaffingPatchValues> {
  const holder = resolveHolderPatch(patch, node.holder);
  if (!holder.ok) return holder;
  const positions = resolveIntPatch(
    'positions' in patch ? patch.positions : node.positions,
    node.positions,
    'La dotación debe ser un entero mayor o igual a 0.',
  );
  if (!positions.ok) return positions;
  const vacancies = resolveIntPatch(
    'vacancies' in patch ? patch.vacancies : node.vacancies,
    node.vacancies,
    'Las vacantes deben ser un entero mayor o igual a 0.',
  );
  if (!vacancies.ok) return vacancies;
  if (vacancies.value !== undefined) {
    if (positions.value === undefined) {
      return { ok: false, reason: 'Las vacantes requieren una dotación definida.' };
    }
    if (vacancies.value > positions.value) {
      return { ok: false, reason: 'Las vacantes no pueden superar la dotación.' };
    }
  }
  return {
    ok: true,
    value: { holder: holder.value, positions: positions.value, vacancies: vacancies.value },
  };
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

  const staffing = resolveStaffingPatch(found.node, patch);
  if (!staffing.ok) return staffing;

  const nextNode = buildPatchedNode(
    found.node,
    {
      title: patch.title !== undefined ? patch.title || 'SIN NOMBRE' : found.node.title,
      style: patch.style ?? found.node.style,
      type: patch.type ?? found.node.type,
    },
    staffing.value,
  );
  const nextTree = mapTree(tree, (current) => (current.id === nodeId ? nextNode : current));
  return { ok: true, tree: nextTree, affectedNodeId: nodeId };
}
