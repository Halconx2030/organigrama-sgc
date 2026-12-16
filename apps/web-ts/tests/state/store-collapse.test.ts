import { describe, expect, it } from 'vitest';
import { createDefaultWorkspace, type OrgNode } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';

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
      {
        id: 'c',
        title: 'AREA C',
        style: 'primary',
        type: 'line',
        children: [{ id: 'd', title: 'EQUIPO D', style: 'primary', type: 'line', children: [] }],
      },
    ],
  };
}

function makeStore(): WorkspaceStore {
  const store = new WorkspaceStore(createDefaultWorkspace());
  store.replaceActiveChart(makeTree(), store.getSnapshot().activeChart.docMeta);
  return store;
}

describe('state/store colapso de ramas', () => {
  it('expone un conjunto vacío inicial, no persiste el estado y no toca el historial', () => {
    const store = makeStore();
    const before = store.getSnapshot();
    expect(before.collapsedNodeIds.size).toBe(0);
    expect(before.selectedNodeId).toBe('r');
    expect(JSON.stringify(before.workspace)).not.toContain('collapsedNodeIds');
    const undoBefore = before.canUndo;

    const result = store.toggleCollapsed('a');
    expect(result).toEqual({ ok: true, message: 'Rama colapsada' });
    const after = store.getSnapshot();
    expect(after.collapsedNodeIds.has('a')).toBe(true);
    expect(before.collapsedNodeIds.has('a')).toBe(false);
    expect(after.canUndo).toBe(undoBefore);
  });

  it('valida nodos inexistentes u hojas y conserva la selección visible', () => {
    const store = makeStore();
    expect(store.toggleCollapsed('inexistente')).toEqual({
      ok: false,
      message: 'Cargo no encontrado.',
    });
    expect(store.toggleCollapsed('b')).toEqual({
      ok: false,
      message: 'Este cargo no tiene ramas para colapsar.',
    });

    store.selectNode('b');
    expect(store.toggleCollapsed('a')).toEqual({ ok: true, message: 'Rama colapsada' });
    expect(store.getSnapshot().selectedNodeId).toBe('a');
    expect(store.toggleCollapsed('a')).toEqual({ ok: true, message: 'Rama expandida' });
    expect(store.getSnapshot().collapsedNodeIds.size).toBe(0);
    expect(store.getSnapshot().selectedNodeId).toBe('a');

    store.selectNode('a');
    expect(store.toggleCollapsed('a').ok).toBe(true);
    expect(store.getSnapshot().selectedNodeId).toBe('a');
  });

  it('selectNode expande ancestros colapsados y respeta la raíz colapsada', () => {
    const store = makeStore();
    store.selectNode('r');
    expect(store.toggleCollapsed('r').ok).toBe(true);
    expect(store.getSnapshot().collapsedNodeIds.has('r')).toBe(true);

    store.selectNode('r');
    expect(store.getSnapshot().collapsedNodeIds.has('r')).toBe(true);

    store.selectNode('d');
    expect(store.getSnapshot().selectedNodeId).toBe('d');
    expect(store.getSnapshot().collapsedNodeIds.has('r')).toBe(false);
  });

  it('colapsa y expande todas las ramas con mensajes y caso sin ramas', () => {
    const store = makeStore();
    store.selectNode('b');
    expect(store.collapseAll()).toEqual({ ok: true, message: 'Ramas colapsadas' });
    const snapshot = store.getSnapshot();
    expect([...snapshot.collapsedNodeIds].sort()).toEqual(['a', 'c', 'r']);
    expect(snapshot.selectedNodeId).toBe('r');

    expect(store.expandAll()).toEqual({ ok: true, message: 'Ramas expandidas' });
    expect(store.getSnapshot().collapsedNodeIds.size).toBe(0);
    expect(store.expandAll()).toEqual({ ok: true, message: 'No hay ramas colapsadas.' });

    const leafStore = new WorkspaceStore(createDefaultWorkspace());
    leafStore.replaceActiveChart(
      { id: 'leaf', title: 'HOJA', style: 'soft', type: 'line', children: [] },
      leafStore.getSnapshot().activeChart.docMeta,
    );
    expect(leafStore.collapseAll()).toEqual({
      ok: false,
      message: 'No hay ramas para colapsar.',
    });
  });

  it('poda ramas eliminadas o reemplazadas y expande ancestros al agregar o reasignar', () => {
    const store = makeStore();
    store.selectNode('a');
    expect(store.toggleCollapsed('a').ok).toBe(true);
    expect(store.deleteSelectedNode().ok).toBe(true);
    expect(store.getSnapshot().collapsedNodeIds.size).toBe(0);

    const store2 = makeStore();
    store2.selectNode('a');
    expect(store2.toggleCollapsed('a').ok).toBe(true);
    expect(store2.addChild('line').ok).toBe(true);
    expect(store2.getSnapshot().collapsedNodeIds.size).toBe(0);

    const store3 = makeStore();
    store3.selectNode('c');
    expect(store3.toggleCollapsed('c').ok).toBe(true);
    store3.selectNode('b');
    expect(store3.reparent('b', 'c').ok).toBe(true);
    expect(store3.getSnapshot().collapsedNodeIds.size).toBe(0);

    const store4 = makeStore();
    store4.selectNode('a');
    expect(store4.toggleCollapsed('a').ok).toBe(true);
    store4.replaceActiveChart(
      { id: 'r2', title: 'NUEVA', style: 'primary', type: 'line', children: [] },
      store4.getSnapshot().activeChart.docMeta,
    );
    expect(store4.getSnapshot().collapsedNodeIds.size).toBe(0);
  });
});
