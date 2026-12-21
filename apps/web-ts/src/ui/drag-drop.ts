import { findNodeAndParent, isDescendant, type OrgNode } from '../domain/index.ts';
import type { WorkspaceStore } from '../state/index.ts';
import { showToast } from './toast.ts';

interface DragState {
  readonly nodeId: string;
  readonly startX: number;
  readonly startY: number;
  readonly initialCenterX: number;
  readonly initialTopY: number;
  readonly svg: Element;
  active: boolean;
  shiftActive: boolean;
  targetId: string | null;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

function readSvgPointScale(svg: Element): Point {
  const parsed = parseViewBoxAttribute(svg.getAttribute('viewBox'));
  const rect = svg.getBoundingClientRect();
  if (!parsed || rect.width <= 0 || rect.height <= 0) return { x: 1, y: 1 };
  const scale = Math.max(parsed.width / rect.width, parsed.height / rect.height);
  return Number.isFinite(scale) && scale > 0 ? { x: scale, y: scale } : { x: 1, y: 1 };
}

function parseViewBoxAttribute(value: string | null): { width: number; height: number } | null {
  if (!value) return null;
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  const width = parts[2]!;
  const height = parts[3]!;
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

function clientDeltaToSvg(svg: Element, dx: number, dy: number): Point {
  const scale = readSvgPointScale(svg);
  return { x: dx * scale.x, y: dy * scale.y };
}

function readNodeRect(group: Element): { left: number; top: number; width: number; height: number } | null {
  const rect = group.querySelector('.node-rect');
  if (!rect) return null;
  const left = Number(rect.getAttribute('x'));
  const top = Number(rect.getAttribute('y'));
  const width = Number(rect.getAttribute('width'));
  const height = Number(rect.getAttribute('height'));
  if (![left, top, width, height].every((value) => Number.isFinite(value))) return null;
  return { left, top, width, height };
}

function clearPreview(svg: Element): void {
  svg.querySelectorAll('.node-dragging, .node-drop-target').forEach((el) => {
    el.classList.remove('node-dragging', 'node-drop-target');
    el.removeAttribute('transform');
  });
}

function clearDropTargets(svg: Element): void {
  svg.querySelectorAll('.node-drop-target').forEach((el) => el.classList.remove('node-drop-target'));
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

  dragState.active = true;
  const found = findNodeAndParent(dragState.nodeId, tree);
  ghost.textContent = found
    ? `${found.node.title} · Shift para reasignar`
    : 'MOVIENDO CARGO · Shift para reasignar';
  ghost.classList.remove('hidden');
  svg.querySelector(`[data-node-id="${CSS.escape(dragState.nodeId)}"]`)?.classList.add('node-dragging');
  return true;
}

function updateFreePreview(
  dragState: DragState,
  e: PointerEvent,
  svg: Element,
): void {
  const group = svg.querySelector(`[data-node-id="${CSS.escape(dragState.nodeId)}"]`);
  if (!group || dragState.shiftActive) {
    group?.removeAttribute('transform');
    return;
  }
  const delta = clientDeltaToSvg(svg, e.clientX - dragState.startX, e.clientY - dragState.startY);
  group.setAttribute('transform', `translate(${delta.x} ${delta.y})`);
}

function canAssignToTarget(
  nodeId: string,
  candidateId: string,
  tree: ReturnType<WorkspaceStore['getSnapshot']>['activeChart']['orgTree'],
): boolean {
  const source = findNodeAndParent(nodeId, tree);
  const target = findNodeAndParent(candidateId, tree);
  if (!source?.parent || !target) return false;
  if (target.node.type === 'staff') return false;
  if (target.node.id === source.parent.id) return false;
  return !isDescendant(source.node, candidateId);
}

function resolveDropTarget(
  e: PointerEvent,
  dragState: DragState,
  tree: ReturnType<WorkspaceStore['getSnapshot']>['activeChart']['orgTree'],
  svg: Element,
): void {
  clearDropTargets(svg);
  dragState.targetId = null;
  if (!e.shiftKey) return;

  const targetGroup = document.elementFromPoint(e.clientX, e.clientY)?.closest('.node-group') ?? null;
  const candidateId = targetGroup?.getAttribute('data-node-id') ?? null;
  if (!candidateId || candidateId === dragState.nodeId) return;
  if (!canAssignToTarget(dragState.nodeId, candidateId, tree)) return;
  targetGroup?.classList.add('node-drop-target');
  dragState.targetId = candidateId;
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

function isModalOpen(): boolean {
  return Array.from(document.querySelectorAll('.modal-backdrop')).some(
    (modal) => !modal.classList.contains('hidden'),
  );
}

function isNavigationBlocked(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.altKey || event.metaKey) return true;
  if (isEditableElement(document.activeElement) || isEditableElement(event.target)) return true;
  return isModalOpen();
}

function handleGlobalKeyboardNavigation(store: WorkspaceStore, event: KeyboardEvent): void {
  if (isNavigationBlocked(event)) return;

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

  const baseSvg = document.getElementById('orgSvg');
  const ghost = document.getElementById('dragGhost');
  if (!baseSvg || !ghost) return;

  const root: Document | HTMLElement = document.getElementById('workspace') ?? document;
  let dragState: DragState | null = null;

  root.addEventListener('pointerdown', (e) => {
    const pointerEvent = e as PointerEvent;
    if (pointerEvent.button !== 0) return;
    const target = pointerEvent.target as Element | null;
    const group = target?.closest('.node-group');
    const nodeId = group?.getAttribute('data-node-id');
    const svg = group?.closest('svg');
    if (!nodeId || !group || !svg) return;
    const box = readNodeRect(group);
    if (!box) return;
    dragState = {
      nodeId,
      startX: pointerEvent.clientX,
      startY: pointerEvent.clientY,
      initialCenterX: box.left + box.width / 2,
      initialTopY: box.top,
      svg,
      active: false,
      shiftActive: pointerEvent.shiftKey,
      targetId: null,
    };
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const tree = store.getSnapshot().activeChart.orgTree;
    if (!activateDragIfMoved(dragState, e, tree, dragState.svg, ghost)) return;
    dragState.shiftActive = e.shiftKey;
    ghost.style.left = `${e.clientX + 12}px`;
    ghost.style.top = `${e.clientY + 12}px`;
    updateFreePreview(dragState, e, dragState.svg);
    resolveDropTarget(e, dragState, tree, dragState.svg);
  });

  const finishDrag = (event: PointerEvent): void => {
    if (!dragState) return;
    const current = dragState;
    dragState = null;

    ghost.classList.add('hidden');
    clearPreview(current.svg);

    if (!current.active) {
      store.selectNode(current.nodeId);
      return;
    }

    const shiftHeld = event.shiftKey;
    if (shiftHeld) {
      if (current.targetId) {
        const res = store.reparent(current.nodeId, current.targetId);
        if (res.message) showToast(res.message);
      }
      return;
    }

    const delta = clientDeltaToSvg(
      current.svg,
      event.clientX - current.startX,
      event.clientY - current.startY,
    );
    const res = store.moveNodePosition(
      current.nodeId,
      current.initialCenterX + delta.x,
      current.initialTopY + delta.y,
    );
    if (!res.ok && res.message) showToast(res.message);
  };

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);

  root.addEventListener('keydown', (event) => {
    handleSvgKeydown(store, event as KeyboardEvent);
  });

  root.addEventListener('dblclick', (e) => {
    const target = e.target as Element | null;
    const group = target?.closest('.node-group');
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
