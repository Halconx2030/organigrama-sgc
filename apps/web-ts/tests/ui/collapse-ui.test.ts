import { beforeEach, describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace, type OrgNode } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import { setupSvgInteractions } from '../../src/ui/index.ts';

function makeTree(): OrgNode {
  return {
    id: 'r',
    title: 'RAIZ',
    style: 'primary',
    type: 'line',
    children: [
      {
        id: 'a',
        title: 'AREA A',
        style: 'primary',
        type: 'line',
        children: [
          { id: 'b', title: 'EQUIPO B', style: 'primary', type: 'line', children: [] },
          { id: 's', title: 'STAFF S', style: 'primary', type: 'staff', children: [] },
        ],
      },
      { id: 'c', title: 'AREA C', style: 'primary', type: 'line', children: [] },
    ],
  };
}

function keydown(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
}

describe('ui colapso por teclado y doble clic', () => {
  let store: WorkspaceStore;

  beforeEach(() => {
    document.documentElement.innerHTML = INDEX_HTML;
    store = new WorkspaceStore(createDefaultWorkspace());
    store.replaceActiveChart(makeTree(), store.getSnapshot().activeChart.docMeta);
    setupSvgInteractions(store);
  });

  it('la tecla C alterna el colapso del nodo seleccionado', () => {
    store.selectNode('a');
    const first = keydown('c');
    expect(first.defaultPrevented).toBe(true);
    expect(store.getSnapshot().collapsedNodeIds.has('a')).toBe(true);

    keydown('C');
    expect(store.getSnapshot().collapsedNodeIds.has('a')).toBe(false);
  });

  it('ArrowDown no navega hacia hijos ocultos de una rama colapsada', () => {
    store.selectNode('a');
    store.toggleCollapsed('a');
    const hiddenMove = keydown('ArrowDown');
    expect(hiddenMove.defaultPrevented).toBe(false);
    expect(store.getSnapshot().selectedNodeId).toBe('a');

    store.toggleCollapsed('a');
    const visibleMove = keydown('ArrowDown');
    expect(visibleMove.defaultPrevented).toBe(true);
    expect(store.getSnapshot().selectedNodeId).toBe('b');
  });

  it('el doble clic en una tarjeta SVG alterna su rama e ignora destinos inválidos', () => {
    const svg = document.getElementById('orgSvg');
    expect(svg).not.toBeNull();
    svg!.insertAdjacentHTML(
      'beforeend',
      '<g class="node-group" data-node-id="a"></g><g class="node-group"></g>',
    );

    const groupA = svg!.querySelector<SVGGElement>('[data-node-id="a"]');
    groupA?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(store.getSnapshot().collapsedNodeIds.has('a')).toBe(true);

    groupA?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(store.getSnapshot().collapsedNodeIds.has('a')).toBe(false);

    svg!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    svg!.querySelector<SVGGElement>('.node-group:not([data-node-id])')?.dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true }),
    );
    expect(store.getSnapshot().collapsedNodeIds.size).toBe(0);
  });

  it('los comandos de colapso están disponibles en el menú Ver', () => {
    for (const id of ['btnToggleCollapse', 'btnExpandAll', 'btnCollapseAll']) {
      const button = document.getElementById(id);
      expect(button?.getAttribute('role')).toBe('menuitem');
      expect(document.getElementById('menuVerPanel')?.contains(button)).toBe(true);
    }
  });
});
