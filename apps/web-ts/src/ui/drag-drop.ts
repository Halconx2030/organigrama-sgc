import { findNodeAndParent, isDescendant } from '../domain/index.ts';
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

/**
 * Configura selección, drag & drop con pointer y navegación por teclado sobre el SVG.
 */
export function setupSvgInteractions(store: WorkspaceStore): void {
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

  svg.addEventListener('keydown', (e) => {
    const group = (e.target as Element | null)?.closest('.node-group');
    const nodeId = group?.getAttribute('data-node-id');
    if (!nodeId) return;

    // Alternativa accesible al arrastre: Alt+flechas reordena entre cargos hermanos.
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      store.selectNode(nodeId);
      const res = store.moveSelectedSibling(e.key === 'ArrowUp' ? -1 : 1);
      if (res.message) showToast(res.message);
      return;
    }

    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    store.selectNode(nodeId);
  });
}
