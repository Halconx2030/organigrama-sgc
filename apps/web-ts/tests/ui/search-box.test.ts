import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace, type OrgNode } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import {
  SearchBoxController,
  normalizeSearchText,
  searchTree,
} from '../../src/ui/index.ts';

const SAMPLE_TREE: OrgNode = {
  id: 'root',
  title: 'GERENTE GENERAL',
  style: 'primary',
  type: 'line',
  children: [
    {
      id: 'sub-rrhh',
      title: 'SUBGERENTE RRHH',
      style: 'primary',
      type: 'line',
      children: [
        { id: 'gestion', title: 'JEFE DE GESTIÓN DE PERSONAS', style: 'primary', type: 'line', children: [] },
      ],
    },
    {
      id: 'asistencia',
      title: 'JEFE CONTROL Y GESTIÓN DE ASISTENCIA',
      style: 'primary',
      type: 'line',
      children: [],
    },
  ],
};

describe('ui/search-box lógica', () => {
  it('normaliza mayúsculas, acentos y espacios', () => {
    expect(normalizeSearchText('  GESTIÓN  ')).toBe('gestion');
    expect(normalizeSearchText('gestion')).toBe('gestion');
    expect(normalizeSearchText('Remuneración')).toBe('remuneracion');
  });

  it('busca por subcadena en preorden, sin distinguir acentos, con ruta completa', () => {
    const matches = searchTree(SAMPLE_TREE, 'gestion');
    expect(matches.map((match) => match.nodeId)).toEqual(['gestion', 'asistencia']);
    expect(matches[0]).toEqual({
      nodeId: 'gestion',
      title: 'JEFE DE GESTIÓN DE PERSONAS',
      path: ['GERENTE GENERAL', 'SUBGERENTE RRHH', 'JEFE DE GESTIÓN DE PERSONAS'],
    });

    const accented = searchTree(SAMPLE_TREE, 'GESTIÓN');
    expect(accented.map((match) => match.nodeId)).toEqual(['gestion', 'asistencia']);
    expect(searchTree(SAMPLE_TREE, '')).toEqual([]);
    expect(searchTree(SAMPLE_TREE, '   ')).toEqual([]);
    expect(searchTree(SAMPLE_TREE, 'inexistente')).toEqual([]);
    expect(searchTree(SAMPLE_TREE, 'gerente').map((match) => match.nodeId)).toEqual([
      'root',
      'sub-rrhh',
    ]);
    expect(searchTree(SAMPLE_TREE, 'general')).toHaveLength(1);
  });
});

describe('ui/search-box controlador', () => {
  let controller: SearchBoxController | null = null;
  let scrollIntoViewSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.documentElement.innerHTML = INDEX_HTML;
    document.body.insertAdjacentHTML('beforeend', '<div data-node-id="jefe-gestion"></div>');
    scrollIntoViewSpy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoViewSpy,
    });
  });

  afterEach(() => {
    controller?.destroy();
    controller = null;
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });

  function setup(): { store: WorkspaceStore; input: HTMLInputElement; results: HTMLElement } {
    const store = new WorkspaceStore(createDefaultWorkspace());
    controller = new SearchBoxController(store);
    controller.bindEvents();
    return {
      store,
      input: document.getElementById('searchInput') as HTMLInputElement,
      results: document.getElementById('searchResults') as HTMLElement,
    };
  }

  it('filtra al escribir, muestra título y ruta, y selecciona/centra/enfoca al hacer clic', () => {
    const { store, input, results } = setup();
    input.value = 'gestion';
    input.dispatchEvent(new Event('input'));

    expect(results.classList.contains('hidden')).toBe(false);
    const buttons = results.querySelectorAll<HTMLButtonElement>('[data-search-node-id]');
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    expect(buttons[0]?.textContent).toContain('JEFE DE GESTIÓN DE PERSONAS');
    expect(buttons[0]?.textContent).toContain('GERENTE GENERAL › SUBGERENTE RRHH › JEFE DE GESTIÓN DE PERSONAS');
    expect(buttons[0]?.textContent).not.toContain(' ›  › ');

    const target = results.querySelector<HTMLButtonElement>('[data-search-node-id="jefe-gestion"]');
    target?.click();

    expect(store.getSnapshot().selectedNodeId).toBe('jefe-gestion');
    expect(results.classList.contains('hidden')).toBe(true);
    expect(results.innerHTML).toBe('');
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: 'center', inline: 'center' });
    expect(document.activeElement?.id).toBe('inputTitle');
  });

  it('elige la primera coincidencia con Enter y muestra Sin resultados cuando no hay coincidencias', () => {
    const { store, input, results } = setup();
    input.value = 'zzz';
    input.dispatchEvent(new Event('input'));
    expect(results.textContent).toContain('Sin resultados');

    input.value = 'gestion';
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(store.getSnapshot().selectedNodeId).toBe('jefe-gestion');
    expect(results.classList.contains('hidden')).toBe(true);
    expect(document.activeElement?.id).toBe('inputTitle');
  });

  it('oculta resultados al limpiar el texto y limpia/enfoca/blur con Escape', () => {
    const { input, results } = setup();
    input.value = 'gestion';
    input.dispatchEvent(new Event('input'));
    expect(results.classList.contains('hidden')).toBe(false);

    input.value = '   ';
    input.dispatchEvent(new Event('input'));
    expect(results.classList.contains('hidden')).toBe(true);

    input.value = 'gestion';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(input.value).toBe('');
    expect(results.classList.contains('hidden')).toBe(true);
    expect(results.innerHTML).toBe('');
    expect(document.activeElement).not.toBe(input);
  });

  it('enfoca el buscador con Ctrl+F incluso desde un campo editable y respeta Alt', () => {
    const { input } = setup();
    const titleInput = document.getElementById('inputTitle') as HTMLTextAreaElement;
    titleInput.focus();
    expect(document.activeElement).toBe(titleInput);

    const ctrlF = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true });
    window.dispatchEvent(ctrlF);
    expect(ctrlF.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);

    input.blur();
    const altCtrlF = new KeyboardEvent('keydown', {
      key: 'f',
      ctrlKey: true,
      altKey: true,
      cancelable: true,
    });
    window.dispatchEvent(altCtrlF);
    expect(altCtrlF.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(input);

    const otherKey = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true });
    window.dispatchEvent(otherKey);
    expect(otherKey.defaultPrevented).toBe(false);
  });

  it('enfoca el buscador desde el botón Ver → Buscar y tolera Enter sin coincidencias', () => {
    const { input, results } = setup();
    document.getElementById('btnFocusSearch')?.click();
    expect(document.activeElement).toBe(input);

    input.value = 'inexistente';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(results.classList.contains('hidden')).toBe(false);

    input.value = '';
    input.dispatchEvent(new Event('input'));
    expect(results.classList.contains('hidden')).toBe(true);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(results.classList.contains('hidden')).toBe(true);
  });

  it('tolera la ausencia de resultados o del input', () => {
    const store = new WorkspaceStore(createDefaultWorkspace());
    const isolated = new SearchBoxController(store);
    document.body.innerHTML = '<input id="searchInput" />';
    expect(() => isolated.bindEvents()).not.toThrow();
    const input = document.getElementById('searchInput') as HTMLInputElement;
    input.value = 'gestion';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    const ctrlF = new KeyboardEvent('keydown', { key: 'F', ctrlKey: true, cancelable: true });
    window.dispatchEvent(ctrlF);
    expect(ctrlF.defaultPrevented).toBe(true);
    isolated.destroy();

    document.body.innerHTML = '<div></div>';
    const noInput = new SearchBoxController(store);
    noInput.bindEvents();
    const ignored = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true });
    window.dispatchEvent(ignored);
    expect(ignored.defaultPrevented).toBe(false);
    noInput.destroy();
  });
});
