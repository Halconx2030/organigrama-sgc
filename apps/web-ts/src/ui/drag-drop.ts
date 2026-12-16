import { findNodeAndParent, isDescendant, type OrgNode } from '../domain/index.ts';
import type { WorkspaceStore } from '../state/index.ts';
import { showToast } from './toast.ts';

interface DragState {
  readonly nodeId: string;
  readonly startX: number;
  readonly startY: number;
  active: boolean;
  targetId: string | null;
}

function activateDragIfMoved(
  dragState: DragState,
  e: PointerEvent,
  tree: ReturnType<WorkspaceStore['getSnapshot']>['activeChart']['orgTree'],
  svg: Element,
  ghost: HTMLElement,
): boolean {
  if (dragState.active) return true;
  if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) < 8) return false;
  if (dragState.nodeId === tree.id) return false;

  dragState.active = true;
  const found = findNodeAndParent(dragState.nodeId, tree);
  ghost.textContent = found ? found.node.title : 'MOVIENDO CARGO';
  ghost.classList.remove('hidden');
  svg.querySelector(`[data-node-id="${CSS.escape(dragState.nodeId)}"]`)?.classList.add('node-dragging');
  return true;
}

function resolveDropTarget(
  e: PointerEvent,
  dragState: DragState,
  tree: ReturnType<WorkspaceStore['getSnapshot']>['activeChart']['orgTree'],
  svg: Element,
): void {
  svg.querySelectorAll('.node-drop-target').forEach((el) => el.classList.remove('node-drop-target'));
  const targetGroup = document.elementFromPoint(e.clientX, e.clientY)?.closest('.node-group') ?? null;
  const candidateId = targetGroup?.getAttribute('data-node-id') ?? null;
  dragState.targetId = null;

  if (!candidateId || candidateId === dragState.nodeId) return;
  const source = findNodeAndParent(dragState.nodeId, tree);
  const target = findNodeAndParent(candidateId, tree);
  if (source && target && target.node.type !== 'staff' && !isDescendant(source.node, candidateId)) {
    targetGroup?.classList.add('node-drop-target');
    dragState.targetId = candidateId;
  }
}

function isEditableElement(element: EventTarget | null): boolean {
  if (!(element instanceof Element)) return false;
  const tag = element.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function isReorderKey(key: string): boolean {
  return key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight';
}

function focusInspectorFromKeyboard(event: KeyboardEvent): boolean {
  const activeTag = document.activeElement?.tagName?.toUpperCase() ?? '';
  const targetTag = event.target instanceof Element ? event.target.tagName.toUpperCase() : '';
  if (activeTag === 'BUTTON' || activeTag === 'A' || targetTag === 'BUTTON' || targetTag === 'A') {
    return false;
  }
  const inputTitle = document.getElementById('inputTitle');
  if (!inputTitle) return false;
  event.preventDefault();
  inputTitle.focus();
  return true;
}

function findNavigationDestination(
  key: string,
  node: OrgNode,
  parent: OrgNode | null,
  collapsedNodeIds: ReadonlySet<string>,
): string | undefined {
  if (key === 'ArrowUp') return parent?.id;
  if (key === 'ArrowDown') {
    if (collapsedNodeIds.has(node.id)) return undefined;
    const firstLineChild = node.children.find((child) => child.type !== 'staff');
    return (firstLineChild ?? node.children[0])?.id;
  }
  if (!parent) return undefined;
  const siblings = parent.children;
  const index = siblings.findIndex((child) => child.id === node.id);
  if (index < 0) return undefined;
  const nextIndex = key === 'ArrowLeft' ? index - 1 : index + 1;
  return siblings[nextIndex]?.id;
}

function handleGlobalKeyboardNavigation(store: WorkspaceStore, event: KeyboardEvent): void {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  if (isEditableElement(document.activeElement) || isEditableElement(event.target)) return;

  const snapshot = store.getSnapshot();
  const tree = snapshot.activeChart.orgTree;
  const found = findNodeAndParent(snapshot.selectedNodeId, tree);
  if (!found) return;

  if (event.key === 'Enter') {
    focusInspectorFromKeyboard(event);
    return;
  }
  if (event.key.toLowerCase() === 'c') {
    event.preventDefault();
    const res = store.toggleCollapsed(snapshot.selectedNodeId);
    if (res.message) showToast(res.message);
    return;
  }
  if (!isReorderKey(event.key)) return;

  const destinationId = findNavigationDestination(
    event.key,
    found.node,
    found.parent,
    snapshot.collapsedNodeIds,
  );
  if (!destinationId) return;
  event.preventDefault();
  store.selectNode(destinationId);
}

function handleSvgKeydown(store: WorkspaceStore, event: KeyboardEvent): void {
  const group = (event.target as Element | null)?.closest('.node-group');
  const nodeId = group?.getAttribute('data-node-id');
  if (!nodeId) return;

  // Alternativa accesible al arrastre: Alt+flechas reordena entre cargos hermanos.
  if (event.altKey && isReorderKey(event.key)) {
    event.preventDefault();
    store.selectNode(nodeId);
    const direction = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1;
    const res = store.moveSelectedSibling(direction);
    if (res.message) showToast(res.message);
    return;
  }

  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  store.selectNode(nodeId);
}

let activeGlobalKeyHandler: ((event: KeyboardEvent) => void) | null = null;

/**
 * Configura selección, drag & drop con pointer y navegación por teclado sobre el SVG.
 */
export function setupSvgInteractions(store: WorkspaceStore): void {
  if (activeGlobalKeyHandler) {
    window.removeEventListener('keydown', activeGlobalKeyHandler);
    activeGlobalKeyHandler = null;
  }

  const svg = document.getElementById('orgSvg');
  const ghost = document.getElementById('dragGhost');
  if (!svg || !ghost) return;

  let dragState: DragState | null = null;

  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const nodeId = (e.target as Element | null)?.closest('.node-group')?.getAttribute('data-node-id');
    if (nodeId) {
      dragState = { nodeId, startX: e.clientX, startY: e.clientY, active: false, targetId: null };
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const tree = store.getSnapshot().activeChart.orgTree;
    if (!activateDragIfMoved(dragState, e, tree, svg, ghost)) {
      if (dragState.nodeId === tree.id) dragState = null;
      return;
    }
    ghost.style.left = `${e.clientX + 12}px`;
    ghost.style.top = `${e.clientY + 12}px`;
    resolveDropTarget(e, dragState, tree, svg);
  });

  const finishDrag = (): void => {
    if (!dragState) return;
    const current = dragState;
    dragState = null;

    ghost.classList.add('hidden');
    svg.querySelectorAll('.node-dragging, .node-drop-target').forEach((el) => {
      el.classList.remove('node-dragging', 'node-drop-target');
    });

    if (!current.active) {
      store.selectNode(current.nodeId);
      return;
    }
    if (current.targetId) {
      const res = store.reparent(current.nodeId, current.targetId);
      if (res.message) showToast(res.message);
    }
  };

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);

  svg.addEventListener('keydown', (event) => handleSvgKeydown(store, event));

  svg.addEventListener('dblclick', (event) => {
    const group = (event.target as Element | null)?.closest('.node-group');
    const nodeId = group?.getAttribute('data-node-id');
    if (!nodeId) return;
    const res = store.toggleCollapsed(nodeId);
    if (res.message) showToast(res.message);
  });

  // Navegación global por teclado cuando hay un nodo seleccionado.
  const handleGlobalKeydown = (event: KeyboardEvent): void => {
    handleGlobalKeyboardNavigation(store, event);
  };

  activeGlobalKeyHandler = handleGlobalKeydown;
  window.addEventListener('keydown', handleGlobalKeydown);
}
