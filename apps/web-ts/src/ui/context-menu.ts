import { findNodeAndParent } from '../domain/index.ts';
import type { WorkspaceStore } from '../state/index.ts';
import type { ConfirmModalController } from './confirm-modal.ts';
import { showToast } from './toast.ts';

const MENU_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End']);

function escapeSelectorValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/["\\]/g, '\\$&');
}

/**
 * Menú contextual sobre cargos del organigrama (clic derecho o Shift+F10).
 */
export class ContextMenuController {
  private nodeId: string | null = null;

  public constructor(
    private readonly store: WorkspaceStore,
    private readonly confirmModal: ConfirmModalController,
  ) {}

  public bindEvents(): void {
    const root: Document | HTMLElement = document.getElementById('workspace') ?? document;
    root.addEventListener('contextmenu', (e) => {
      const event = e as MouseEvent;
      const target = event.target as Element | null;
      const group = target?.closest('.node-group');
      const nodeId = group?.getAttribute('data-node-id');
      if (!nodeId) return;
      event.preventDefault();
      this.store.selectNode(nodeId);
      this.open(nodeId, event.clientX, event.clientY);
    });

    root.addEventListener('keydown', (e) => {
      const event = e as KeyboardEvent;
      const isMenuKey = event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
      if (!isMenuKey) return;
      const target = event.target as Element | null;
      const group = target?.closest('.node-group');
      const nodeId = group?.getAttribute('data-node-id');
      if (!nodeId || !group) return;
      event.preventDefault();
      this.store.selectNode(nodeId);
      const rect = group.getBoundingClientRect();
      this.open(nodeId, rect.left + 8, rect.bottom);
    });

    const menu = this.getMenu();
    menu?.addEventListener('keydown', (event) => this.onMenuKeydown(event));

    document.getElementById('btnCtxEdit')?.addEventListener('click', () => this.actionEdit());
    document.getElementById('btnCtxAddLine')?.addEventListener('click', () =>
      this.actionAddChild('line'),
    );
    document.getElementById('btnCtxAddStaff')?.addEventListener('click', () =>
      this.actionAddChild('staff'),
    );
    document.getElementById('btnCtxDuplicate')?.addEventListener('click', () =>
      this.actionDuplicate(),
    );
    document.getElementById('btnCtxToggle')?.addEventListener('click', () => this.actionToggle());
    document.getElementById('btnCtxDelete')?.addEventListener('click', () => this.actionDelete());

    document.addEventListener('click', (event) => {
      if (!this.isOpen()) return;
      const target = event.target as Node | null;
      const currentMenu = this.getMenu();
      if (currentMenu && target && currentMenu.contains(target)) return;
      this.close();
    });
    window.addEventListener('resize', () => this.close());
    const scrollTarget: HTMLElement | Window =
      document.getElementById('workspace') ?? window;
    scrollTarget.addEventListener('scroll', () => this.close(), { passive: true });
  }

  public isOpen(): boolean {
    const menu = this.getMenu();
    return !!menu && !menu.classList.contains('hidden');
  }

  public open(nodeId: string, x: number, y: number): void {
    const menu = this.getMenu();
    if (!menu) return;
    const snapshot = this.store.getSnapshot();
    const found = findNodeAndParent(nodeId, snapshot.activeChart.orgTree);
    if (!found) return;
    this.nodeId = nodeId;
    const node = found.node;
    const isRoot = found.parent === null;
    const isStaff = node.type === 'staff';
    this.setDisabled('btnCtxAddLine', isStaff);
    this.setDisabled('btnCtxAddStaff', isStaff);
    this.setDisabled('btnCtxDuplicate', isRoot);
    this.setDisabled('btnCtxDelete', isRoot);
    this.setDisabled('btnCtxToggle', isStaff || node.children.length === 0);
    const toggleLabel = document.getElementById('ctxToggleLabel');
    if (toggleLabel) {
      toggleLabel.textContent = snapshot.collapsedNodeIds.has(nodeId)
        ? 'Expandir rama'
        : 'Colapsar rama';
    }
    menu.classList.remove('hidden');
    const menuWidth = menu.offsetWidth || 224;
    const menuHeight = menu.offsetHeight || 280;
    const viewportWidth = window.innerWidth || 1024;
    const viewportHeight = window.innerHeight || 768;
    menu.style.left = `${Math.max(8, Math.min(x, viewportWidth - menuWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, viewportHeight - menuHeight - 8))}px`;
    this.enabledItems(menu)[0]?.focus();
  }

  public close(returnFocus = false): void {
    const nodeId = this.nodeId;
    this.nodeId = null;
    this.getMenu()?.classList.add('hidden');
    if (returnFocus && nodeId) {
      const group = document.querySelector(
        `.node-group[data-node-id="${escapeSelectorValue(nodeId)}"]`,
      );
      (group as HTMLElement | null)?.focus?.();
    }
  }

  private getMenu(): HTMLElement | null {
    return document.getElementById('nodeContextMenu');
  }

  private enabledItems(menu: HTMLElement): HTMLButtonElement[] {
    return Array.from(
      menu.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)'),
    );
  }

  private setDisabled(id: string, disabled: boolean): void {
    const button = document.getElementById(id) as HTMLButtonElement | null;
    if (button) button.disabled = disabled;
  }

  private onMenuKeydown(event: KeyboardEvent): void {
    const menu = this.getMenu();
    if (!menu) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
      return;
    }
    if (event.key === 'Tab') {
      this.close();
      return;
    }
    if (!MENU_KEYS.has(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const items = this.enabledItems(menu);
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = 0;
    if (event.key === 'ArrowDown') next = (current + 1) % items.length;
    else if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    else if (event.key === 'End') next = items.length - 1;
    items[next]?.focus();
  }

  private actionEdit(): void {
    const nodeId = this.nodeId;
    this.close();
    if (!nodeId) return;
    this.store.selectNode(nodeId);
    const panel = document.getElementById('inspectorPanel');
    if (panel?.classList.contains('is-collapsed')) {
      document.getElementById('btnToggleInspector')?.click();
    }
    document.getElementById('inputTitle')?.focus();
  }

  private actionAddChild(relationType: 'line' | 'staff'): void {
    const nodeId = this.nodeId;
    this.close();
    if (!nodeId) return;
    this.store.selectNode(nodeId);
    const res = this.store.addChild(relationType);
    if (res.message) showToast(res.message);
  }

  private actionDuplicate(): void {
    const nodeId = this.nodeId;
    this.close();
    if (!nodeId) return;
    const res = this.store.duplicateBranch(nodeId);
    if (res.message) showToast(res.message);
  }

  private actionToggle(): void {
    const nodeId = this.nodeId;
    this.close();
    if (!nodeId) return;
    const res = this.store.toggleCollapsed(nodeId);
    if (res.message) showToast(res.message);
  }

  private actionDelete(): void {
    const nodeId = this.nodeId;
    this.close();
    if (!nodeId) return;
    const found = findNodeAndParent(nodeId, this.store.getSnapshot().activeChart.orgTree);
    if (!found?.parent) return;
    const branchNote = found.node.children.length > 0 ? ' y toda su rama dependiente' : '';
    this.confirmModal.open(
      'Eliminar cargo',
      `¿Seguro que deseas eliminar "${found.node.title}"${branchNote}? Puedes revertirlo con Deshacer (Ctrl+Z).`,
      () => {
        const res = this.store.deleteNodeById(nodeId);
        if (res.message) showToast(res.message);
      },
    );
  }
}
