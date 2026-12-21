import { describe, expect, it } from 'vitest';
import { createDefaultWorkspace, findNodeAndParent, type MultiCompanyWorkspace } from '../../src/domain/index.ts';
import type { WorkspaceStorage } from '../../src/persistence/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';

class MemoryStorage implements WorkspaceStorage {
  public saved: MultiCompanyWorkspace | null = null;
  public loadWorkspace() {
    return Promise.resolve({ workspace: this.saved, warning: null });
  }
  public saveWorkspace(workspace: MultiCompanyWorkspace) {
    this.saved = workspace;
    return Promise.resolve(null);
  }
}

describe('state/store', () => {
  it('coordina edición, undo/redo, árbol y aislamiento multi-empresa', async () => {
    const storage = new MemoryStorage();
    const store = new WorkspaceStore(createDefaultWorkspace(), storage);
    await store.initialize();

    store.selectNode('asist-com');
    expect(store.updateSelectedNode({ title: 'EJECUTIVO COMERCIAL' }).ok).toBe(true);
    expect(store.undo().ok).toBe(true);
    expect(store.redo().ok).toBe(true);

    // Operaciones de árbol en store
    store.selectNode('adm-cert');
    expect(store.moveSelectedSibling(1).ok).toBe(true);
    expect(store.reparent('adm-cert', 'jefe-gestion').ok).toBe(true);
    expect(store.addChild('line').ok).toBe(true);
    expect(store.deleteSelectedNode().ok).toBe(true);
    store.resetActiveChartToDefault();
    expect(store.getSnapshot().activeChart.orgTree.id).toBe('root');

    // Operaciones multi-empresa y multi-organigrama
    store.createCompanyProfile({ name: 'Empresa Dos S.A.' });
    const comp2Id = store.getSnapshot().activeCompany.companyId;
    store.updateCompanyProfile(comp2Id, { name: 'Empresa Dos Editada' });
    expect(store.getSnapshot().activeCompany.name).toBe('Empresa Dos Editada');

    store.createChartEntry('Planta Norte');
    const chart2Id = store.getSnapshot().activeChart.chartId;
    store.duplicateChartEntry(chart2Id);
    const chart3Id = store.getSnapshot().activeChart.chartId;
    store.renameChartEntry(chart3Id, 'Planta Sur');
    expect(store.getSnapshot().activeChart.name).toBe('Planta Sur');
    store.selectChart(chart2Id);
    expect(store.deleteChartEntry(chart3Id).ok).toBe(true);

    const comp1Id = store.getSnapshot().workspace.companies[0]!.companyId;
    store.selectCompany(comp1Id);
    expect(store.deleteCompanyProfile(comp2Id).ok).toBe(true);
    expect(store.deleteCompanyProfile(comp1Id).ok).toBe(false);

    // Reemplazo directo
    const fresh = createDefaultWorkspace();
    store.replaceWorkspace(fresh);
    store.replaceActiveChart(fresh.companies[0]!.charts[0]!.orgTree);
    await store.flush();
    expect(storage.saved?.companies).toHaveLength(1);
  });

  it('duplica ramas, elimina por nodo y permite deshacer', async () => {
    const store = new WorkspaceStore(createDefaultWorkspace(), new MemoryStorage());
    await store.initialize();
    const rootBefore = store.getSnapshot().activeChart.orgTree;
    const subIndex = rootBefore.children.findIndex((child) => child.id === 'sub-operaciones');

    const duplicated = store.duplicateBranch('sub-operaciones');
    expect(duplicated.ok).toBe(true);
    expect(duplicated.message).toContain('SUB GERENTE DE OPERACIONES');
    const rootAfter = store.getSnapshot().activeChart.orgTree;
    const clone = rootAfter.children[subIndex + 1];
    expect(clone?.id).not.toBe('sub-operaciones');
    expect(store.getSnapshot().selectedNodeId).toBe(clone?.id);

    expect(store.duplicateBranch('root')).toEqual({
      ok: false,
      message: 'La Gerencia General no puede duplicarse.',
    });

    expect(store.undo().ok).toBe(true);
    expect(store.getSnapshot().activeChart.orgTree.children).toHaveLength(rootBefore.children.length);

    const deleted = store.deleteNodeById('jefe-procesos');
    expect(deleted.ok).toBe(true);
    expect(store.getSnapshot().selectedNodeId).toBe('sub-rrhh');
    expect(
      findNodeAndParent('jefe-procesos', store.getSnapshot().activeChart.orgTree),
    ).toBeNull();
    expect(store.deleteNodeById('root').ok).toBe(false);
    store.selectNode('sub-operaciones');
    expect(store.deleteSelectedNode().ok).toBe(true);
  });
});
