import { beforeEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { DEFAULT_COMPANY_THEME, DEFAULT_META, DEFAULT_ORG_DATA, createDefaultWorkspace, findNodeAndParent } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import {
  ConfirmModalController,
  ContextMenuController,
  InspectorSidebarController,
  renderA4Sheet,
} from '../../src/ui/index.ts';

interface Fixture {
  store: WorkspaceStore;
  confirmModal: ConfirmModalController;
  sidebar: InspectorSidebarController;
  menu: ContextMenuController;
  menuEl: HTMLElement;
}

function setup(): Fixture {
  document.documentElement.innerHTML = INDEX_HTML;
  const store = new WorkspaceStore(createDefaultWorkspace());
  const confirmModal = new ConfirmModalController();
  confirmModal.bindEvents();
  const sidebar = new InspectorSidebarController();
  sidebar.initialize();
  sidebar.bindEvents();
  const menu = new ContextMenuController(store, confirmModal);
  menu.bindEvents();
  renderA4Sheet(DEFAULT_ORG_DATA, DEFAULT_META, 'root', DEFAULT_COMPANY_THEME);
  return {
    store,
    confirmModal,
    sidebar,
    menu,
    menuEl: document.getElementById('nodeContextMenu') as HTMLElement,
  };
}

function openOn(nodeId: string, x = 100, y = 120): MouseEvent {
  const group = document.querySelector(`.node-group[data-node-id="${nodeId}"]`);
  if (!group) throw new Error(`No existe el nodo ${nodeId}`);
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
  });
  group.dispatchEvent(event);
  return event;
}

describe('ui/context-menu', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.documentElement.innerHTML = '';
  });

  it('abre con clic derecho, selecciona el nodo, enfoca Editar y ajusta acciones según el cargo', () => {
    const { store, menu, menuEl } = setup();
    const event = openOn('sub-operaciones', 100, 120);
    expect(event.defaultPrevented).toBe(true);
    expect(menu.isOpen()).toBe(true);
    expect(menuEl.classList.contains('hidden')).toBe(false);
    expect(menuEl.getAttribute('aria-label')).toBe('Acciones del cargo');
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');
    expect(document.activeElement?.id).toBe('btnCtxEdit');
    expect(menuEl.style.left).toBe('100px');
    expect(menuEl.style.top).toBe('120px');

    // Un clic derecho sobre el fondo no abre el menú.
    document.body.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }),
    );
    expect(menu.isOpen()).toBe(true);

    menu.close();
    openOn('root');
    expect((document.getElementById('btnCtxDuplicate') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('btnCtxDelete') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('btnCtxToggle') as HTMLButtonElement).disabled).toBe(false);
    expect(document.getElementById('ctxToggleLabel')?.textContent).toBe('Colapsar rama');
    expect((document.getElementById('btnCtxAddLine') as HTMLButtonElement).disabled).toBe(false);

    menu.close();
    openOn('asist-op');
    expect((document.getElementById('btnCtxAddLine') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('btnCtxAddStaff') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('btnCtxToggle') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('btnCtxDuplicate') as HTMLButtonElement).disabled).toBe(false);

    menu.close();
    openOn('adm-cert');
    expect((document.getElementById('btnCtxToggle') as HTMLButtonElement).disabled).toBe(true);
  });

  it('muestra Expandir rama si el nodo está colapsado y alterna el colapso', () => {
    const { store, menu } = setup();
    expect(store.toggleCollapsed('sub-operaciones').ok).toBe(true);
    openOn('sub-operaciones');
    expect(document.getElementById('ctxToggleLabel')?.textContent).toBe('Expandir rama');
    (document.getElementById('btnCtxToggle') as HTMLButtonElement).click();
    expect(menu.isOpen()).toBe(false);
    expect(store.getSnapshot().collapsedNodeIds.has('sub-operaciones')).toBe(false);
    expect(document.getElementById('toastMsg')?.textContent).toContain('Rama expandida');
  });

  it('agrega sub-área y agrega staff al cargo seleccionado', () => {
    const { store, menu } = setup();

    openOn('adm-cert');
    (document.getElementById('btnCtxAddLine') as HTMLButtonElement).click();
    expect(menu.isOpen()).toBe(false);
    const withLine = store.getSnapshot().activeChart.orgTree;
    const admCert = findNodeAndParent('adm-cert', withLine)?.node;
    expect(admCert?.children.some((c) => c.type === 'line')).toBe(true);

    openOn('adm-cert');
    (document.getElementById('btnCtxAddStaff') as HTMLButtonElement).click();
    const withStaff = store.getSnapshot().activeChart.orgTree;
    const admCertStaff = findNodeAndParent('adm-cert', withStaff)?.node;
    expect(admCertStaff?.children.some((c) => c.type === 'staff')).toBe(true);
  });

  it('duplica rama con nuevos IDs y selecciona la copia', () => {
    const { store, menu } = setup();
    const rootBefore = store.getSnapshot().activeChart.orgTree;
    const subBefore = findNodeAndParent('sub-operaciones', rootBefore)?.node;
    openOn('sub-operaciones');
    (document.getElementById('btnCtxDuplicate') as HTMLButtonElement).click();
    expect(menu.isOpen()).toBe(false);
    const rootAfter = store.getSnapshot().activeChart.orgTree;
    const subIndex = rootAfter.children.findIndex((c) => c.id === 'sub-operaciones');
    const clone = rootAfter.children[subIndex + 1];
    expect(clone).toBeTruthy();
    if (!clone) return;
    expect(clone.id).not.toBe('sub-operaciones');
    expect(clone.children).toHaveLength(subBefore ? subBefore.children.length : -1);
    expect(store.getSnapshot().selectedNodeId).toBe(clone.id);
    expect(document.getElementById('toastMsg')?.textContent).toContain('duplicada');
  });

  it('abre el inspector y enfoca el título desde Editar cargo', () => {
    const { store, menu, sidebar } = setup();
    sidebar.setCollapsed(true);
    expect(document.getElementById('inspectorPanel')?.classList.contains('is-collapsed')).toBe(true);
    openOn('sub-operaciones');
    (document.getElementById('btnCtxEdit') as HTMLButtonElement).click();
    expect(menu.isOpen()).toBe(false);
    expect(document.getElementById('inspectorPanel')?.classList.contains('is-collapsed')).toBe(false);
    expect(document.activeElement?.id).toBe('inputTitle');
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');
  });

  it('solicita confirmación antes de eliminar un cargo y permite cancelar o confirmar', () => {
    const { store, menu } = setup();
    openOn('sub-operaciones');
    (document.getElementById('btnCtxDelete') as HTMLButtonElement).click();
    expect(menu.isOpen()).toBe(false);
    const modal = document.getElementById('modal-confirm') as HTMLElement;
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('confirmMessage')?.textContent).toContain('SUB GERENTE DE OPERACIONES');
    expect(document.getElementById('confirmMessage')?.textContent).toContain('rama dependiente');
    (document.getElementById('btnConfirmCancel') as HTMLButtonElement).click();
    expect(store.getSnapshot().activeChart.orgTree.children.some((c) => c.id === 'sub-operaciones')).toBe(true);

    openOn('sub-operaciones');
    (document.getElementById('btnCtxDelete') as HTMLButtonElement).click();
    (document.getElementById('btnConfirmOk') as HTMLButtonElement).click();
    expect(store.getSnapshot().activeChart.orgTree.children.some((c) => c.id === 'sub-operaciones')).toBe(false);
    expect(store.getSnapshot().selectedNodeId).toBe('root');
    expect(document.getElementById('toastMsg')?.textContent).toContain('Cargo eliminado');

    // Un cargo hoja no añade la nota de rama dependiente.
    openOn('adm-cert');
    (document.getElementById('btnCtxDelete') as HTMLButtonElement).click();
    expect(document.getElementById('confirmMessage')?.textContent).not.toContain('rama dependiente');
    (document.getElementById('btnConfirmCancel') as HTMLButtonElement).click();
  });

  it('abre con teclado (Shift+F10 y tecla Menú) y soporta navegación, Escape y Tab', () => {
    const { menu, menuEl } = setup();
    const rootGroup = document.querySelector('.node-group[data-node-id="root"]') as Element;
    const shiftF10 = new KeyboardEvent('keydown', {
      key: 'F10',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    rootGroup.dispatchEvent(shiftF10);
    expect(shiftF10.defaultPrevented).toBe(true);
    expect(menu.isOpen()).toBe(true);
    expect(menuEl.style.left).toBe('8px');
    expect(document.activeElement?.id).toBe('btnCtxEdit');

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement?.id).toBe('btnCtxAddLine');
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(document.activeElement?.id).toBe('btnCtxToggle');
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    expect(document.activeElement?.id).toBe('btnCtxEdit');
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(document.activeElement?.id).toBe('btnCtxToggle');
    const otherKey = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    menuEl.dispatchEvent(otherKey);
    expect(otherKey.defaultPrevented).toBe(false);

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    menuEl.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(menu.isOpen()).toBe(false);
    expect(document.activeElement).toBe(rootGroup);

    const contextMenuKey = new KeyboardEvent('keydown', {
      key: 'ContextMenu',
      bubbles: true,
      cancelable: true,
    });
    rootGroup.dispatchEvent(contextMenuKey);
    expect(contextMenuKey.defaultPrevented).toBe(true);
    expect(menu.isOpen()).toBe(true);
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(menu.isOpen()).toBe(false);
  });

  it('se cierra al hacer clic fuera, al redimensionar o al desplazar el lienzo', () => {
    const { menu, menuEl } = setup();

    openOn('root');
    menuEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(menu.isOpen()).toBe(true);
    document.getElementById('btnCtxEdit')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(menu.isOpen()).toBe(false);

    openOn('root');
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(menu.isOpen()).toBe(false);

    openOn('root');
    window.dispatchEvent(new Event('resize'));
    expect(menu.isOpen()).toBe(false);

    openOn('root');
    document.getElementById('workspace')?.dispatchEvent(new Event('scroll'));
    expect(menu.isOpen()).toBe(false);
  });

  it('tolera ausencia del DOM, nodos inexistentes y teclas no aplicables', () => {
    document.documentElement.innerHTML = INDEX_HTML;
    const store = new WorkspaceStore(createDefaultWorkspace());
    const confirmModal = new ConfirmModalController();
    const menu = new ContextMenuController(store, confirmModal);
    expect(() => menu.bindEvents()).not.toThrow();
    menu.open('no-existe', 10, 10);
    expect(menu.isOpen()).toBe(false);
    const rootGroup = document.querySelector('.node-group[data-node-id="root"]');
    rootGroup?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', bubbles: true }));
    expect(menu.isOpen()).toBe(false);

    document.body.innerHTML = '';
    const sparse = new ContextMenuController(store, confirmModal);
    expect(() => {
      sparse.bindEvents();
      sparse.open('root', 0, 0);
      sparse.close();
      sparse.close(true);
    }).not.toThrow();
    expect(sparse.isOpen()).toBe(false);

    document.body.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }),
    );
    expect(sparse.isOpen()).toBe(false);
  });
});
