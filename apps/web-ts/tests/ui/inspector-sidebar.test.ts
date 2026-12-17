import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INSPECTOR_COLLAPSE_STORAGE_KEY,
  InspectorSidebarController,
  applyInspectorCollapsed,
  readStoredCollapsed,
} from '../../src/ui/inspector-sidebar.ts';

interface MemoryStorage extends Storage {
  data: Map<string, string>;
}

function createMemoryStorage(): MemoryStorage {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, String(value));
    },
  };
}

type RailActionName = 'expand' | 'search' | 'edit' | 'meta' | 'export';

function mountSidebar(): {
  panel: HTMLElement;
  toggle: HTMLButtonElement;
  railButtons: Record<RailActionName, HTMLButtonElement>;
} {
  const panel = document.createElement('aside');
  panel.id = 'inspectorPanel';
  document.body.appendChild(panel);

  const toggle = document.createElement('button');
  toggle.id = 'btnToggleInspector';
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'true');
  document.body.appendChild(toggle);

  const railButtons = {} as Record<RailActionName, HTMLButtonElement>;
  for (const action of ['expand', 'search', 'edit', 'meta', 'export'] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.railAction = action;
    document.body.appendChild(button);
    railButtons[action] = button;
  }

  for (const id of ['searchInput', 'inputTitle', 'btnOpenMeta', 'btnExportPdf']) {
    const element = document.createElement(id === 'searchInput' || id === 'inputTitle' ? 'input' : 'button');
    element.id = id;
    document.body.appendChild(element);
  }

  return { panel, toggle, railButtons };
}

describe('inspector-sidebar', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lee el estado colapsado guardado (true solo si es exactamente "true")', () => {
    expect(readStoredCollapsed()).toBe(false);
    storage.setItem(INSPECTOR_COLLAPSE_STORAGE_KEY, 'true');
    expect(readStoredCollapsed()).toBe(true);
    storage.setItem(INSPECTOR_COLLAPSE_STORAGE_KEY, 'false');
    expect(readStoredCollapsed()).toBe(false);
    storage.setItem(INSPECTOR_COLLAPSE_STORAGE_KEY, 'otro');
    expect(readStoredCollapsed()).toBe(false);
  });

  it('tolera errores de almacenamiento al leer', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('storage blocked');
      },
    });
    expect(readStoredCollapsed()).toBe(false);
  });

  it('aplica el estado colapsado a panel y botón', () => {
    const { panel, toggle } = mountSidebar();

    applyInspectorCollapsed(true);
    expect(panel.classList.contains('is-collapsed')).toBe(true);
    expect(toggle.classList.contains('is-collapsed')).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Mostrar panel lateral');
    expect(toggle.getAttribute('title')).toBe('Mostrar panel lateral');

    applyInspectorCollapsed(false);
    expect(panel.classList.contains('is-collapsed')).toBe(false);
    expect(toggle.classList.contains('is-collapsed')).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Ocultar panel lateral');
    expect(toggle.getAttribute('title')).toBe('Ocultar panel lateral');
  });

  it('tolera ausencia de panel o botón', () => {
    applyInspectorCollapsed(true);
    const panel = document.createElement('aside');
    panel.id = 'inspectorPanel';
    document.body.appendChild(panel);
    applyInspectorCollapsed(true);
    expect(panel.classList.contains('is-collapsed')).toBe(true);
  });

  it('inicializa desde localStorage y alterna con el botón persistente', () => {
    storage.setItem(INSPECTOR_COLLAPSE_STORAGE_KEY, 'true');
    const { panel, toggle } = mountSidebar();
    const controller = new InspectorSidebarController();

    controller.initialize();
    expect(controller.isCollapsed()).toBe(true);
    expect(panel.classList.contains('is-collapsed')).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    controller.bindEvents();
    toggle.click();
    expect(controller.isCollapsed()).toBe(false);
    expect(panel.classList.contains('is-collapsed')).toBe(false);
    expect(storage.getItem(INSPECTOR_COLLAPSE_STORAGE_KEY)).toBe('false');

    toggle.click();
    expect(controller.isCollapsed()).toBe(true);
    expect(storage.getItem(INSPECTOR_COLLAPSE_STORAGE_KEY)).toBe('true');
  });

  it('expande y enfoca el buscador o el editor desde los accesos rápidos', () => {
    const { panel, toggle, railButtons } = mountSidebar();
    const controller = new InspectorSidebarController();
    controller.initialize();
    controller.bindEvents();
    controller.setCollapsed(true);

    railButtons.expand.click();
    expect(controller.isCollapsed()).toBe(false);
    expect(panel.classList.contains('is-collapsed')).toBe(false);
    expect(document.activeElement).toBe(toggle);

    controller.setCollapsed(true);
    railButtons.search.click();
    expect(controller.isCollapsed()).toBe(false);
    expect(document.activeElement).toBe(document.getElementById('searchInput'));

    controller.setCollapsed(true);
    railButtons.edit.click();
    expect(controller.isCollapsed()).toBe(false);
    expect(document.activeElement).toBe(document.getElementById('inputTitle'));
  });

  it('dispara Datos SGC y Exportar PDF desde el riel sin expandir el panel', () => {
    const { railButtons } = mountSidebar();
    const meta = document.getElementById('btnOpenMeta')!;
    const pdf = document.getElementById('btnExportPdf')!;
    const metaSpy = vi.fn();
    const pdfSpy = vi.fn();
    meta.addEventListener('click', metaSpy);
    pdf.addEventListener('click', pdfSpy);

    const controller = new InspectorSidebarController();
    controller.initialize();
    controller.bindEvents();

    railButtons.meta.click();
    expect(metaSpy).toHaveBeenCalledTimes(1);
    railButtons.export.click();
    expect(pdfSpy).toHaveBeenCalledTimes(1);
    expect(controller.isCollapsed()).toBe(false);
  });

  it('ignora acciones desconocidas y tolera DOM incompleto o error al persistir', () => {
    const unknown = document.createElement('button');
    unknown.dataset.railAction = 'desconocida';
    document.body.appendChild(unknown);

    const controller = new InspectorSidebarController();
    controller.initialize();
    controller.bindEvents();
    unknown.click();
    expect(controller.isCollapsed()).toBe(false);

    document.body.innerHTML = '';
    const loneController = new InspectorSidebarController();
    loneController.initialize();
    loneController.bindEvents();
    loneController.setCollapsed(true);
    expect(loneController.isCollapsed()).toBe(true);

    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
    });
    loneController.setCollapsed(false);
    expect(loneController.isCollapsed()).toBe(false);
  });
});
