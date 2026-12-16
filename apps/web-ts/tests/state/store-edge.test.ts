import { describe, expect, it } from 'vitest';
import { DEFAULT_META, createDefaultWorkspace, type MultiCompanyWorkspace } from '../../src/domain/index.ts';
import type { WorkspaceStorage } from '../../src/persistence/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';

class ScriptedStorage implements WorkspaceStorage {
  public saved: MultiCompanyWorkspace | null = null;
  public saveCount = 0;
  public constructor(
    private readonly loaded: MultiCompanyWorkspace | null = null,
    private readonly warning: string | null = null,
    private readonly behavior: 'ok' | 'warn' | 'throw' = 'ok',
  ) {}

  public loadWorkspace() {
    return Promise.resolve({ workspace: this.loaded, warning: this.warning });
  }

  public saveWorkspace(workspace: MultiCompanyWorkspace): Promise<string | null> {
    this.saveCount += 1;
    if (this.behavior === 'throw') return Promise.reject(new Error('fallo de almacenamiento'));
    this.saved = workspace;
    return Promise.resolve(this.behavior === 'warn' ? 'No se pudo persistir en disco.' : null);
  }
}

describe('state/store avanzado', () => {
  it('inicializa sin almacenamiento, carga workspace y expone advertencias', async () => {
    const empty = new WorkspaceStore();
    expect(await empty.initialize()).toBeNull();

    const warning = new WorkspaceStore(undefined, new ScriptedStorage(null, 'Datos recuperados parcialmente.'));
    expect(await warning.initialize()).toBe('Datos recuperados parcialmente.');

    const stored = createDefaultWorkspace();
    (stored as unknown as { companies: Array<{ name: string }> }).companies[0]!.name =
      'Cargada desde disco';
    const loaded = new WorkspaceStore(undefined, new ScriptedStorage(stored));
    expect(await loaded.initialize()).toBeNull();
    expect(loaded.getSnapshot().activeCompany.name).toBe('Cargada desde disco');
  });

  it('agrupa guardados, fuerza flush y notifica errores de persistencia', async () => {
    const storage = new ScriptedStorage();
    const store = new WorkspaceStore(createDefaultWorkspace(), storage);
    const errors: string[] = [];
    store.setSaveErrorHandler((message) => errors.push(message));

    store.updateMeta({ ...DEFAULT_META, logo: 'Cambio 1' });
    store.updateMeta({ ...DEFAULT_META, logo: 'Cambio 2' });
    expect(storage.saveCount).toBe(0);
    await store.flush();
    expect(storage.saveCount).toBe(1);
    expect(storage.saved?.companies[0]?.charts[0]?.docMeta.logo).toBe('Cambio 2');

    const warningStorage = new ScriptedStorage(null, null, 'warn');
    const warned = new WorkspaceStore(createDefaultWorkspace(), warningStorage);
    const warnings: string[] = [];
    warned.setSaveErrorHandler((message) => warnings.push(message));
    warned.updateMeta(DEFAULT_META);
    await warned.flush();
    expect(warnings).toEqual(['No se pudo persistir en disco.']);

    const failing = new ScriptedStorage(null, null, 'throw');
    const failed = new WorkspaceStore(createDefaultWorkspace(), failing);
    const failures: string[] = [];
    failed.setSaveErrorHandler((message) => failures.push(message));
    failed.updateMeta(DEFAULT_META);
    await failed.flush();
    expect(failures).toEqual(['No se pudo guardar el espacio de trabajo.']);
  });

  it('suscripción, selección inválida y acciones rechazadas no corrompen el estado', () => {
    const store = new WorkspaceStore(createDefaultWorkspace());
    const states: string[] = [];
    const unsubscribe = store.subscribe((state) => states.push(state.activeChart.name));
    expect(states).toHaveLength(1);
    unsubscribe();

    const initialSelection = store.getSnapshot().selectedNodeId;
    store.selectNode('nodo-inexistente');
    expect(store.getSnapshot().selectedNodeId).toBe(initialSelection);

    expect(store.updateSelectedNode({ title: 'x' }, false).ok).toBe(true);
    store.selectNode('root');
    expect(store.deleteSelectedNode().ok).toBe(false);
    expect(store.moveSelectedSibling(-1).ok).toBe(false);
    expect(store.updateSelectedNode({ type: 'staff' }).ok).toBe(false);
    expect(store.reparent('inexistente', 'root').ok).toBe(false);

    expect(store.undo().ok).toBe(false);
    expect(store.redo().ok).toBe(false);
    expect(store.deleteCompanyProfile('inexistente').ok).toBe(false);
    expect(store.deleteChartEntry('inexistente').ok).toBe(false);
    expect(states).toHaveLength(1);
  });

  it('reemplaza workspace y organigrama limpiando historial y selección', () => {
    const store = new WorkspaceStore(createDefaultWorkspace());
    store.selectNode('asist-com');
    store.updateSelectedNode({ title: 'EDITADO' });
    expect(store.undo().ok).toBe(true);

    const fresh = createDefaultWorkspace();
    store.replaceWorkspace(fresh);
    expect(store.getSnapshot().activeChart.orgTree.title).toBe('GERENTE GENERAL');
    expect(store.undo().ok).toBe(false);
    expect(store.getSnapshot().selectedNodeId).toBe('asist-com');

    store.selectNode('asist-com');
    store.replaceActiveChart(fresh.companies[0]!.charts[0]!.orgTree);
    expect(store.getSnapshot().selectedNodeId).toBe('root');
    expect(store.getSnapshot().activeChart.docMeta.logo).toBe(fresh.companies[0]!.charts[0]!.docMeta.logo);

    store.replaceActiveChart(fresh.companies[0]!.charts[0]!.orgTree, { ...DEFAULT_META, logo: 'Nuevo' });
    expect(store.getSnapshot().activeChart.docMeta.logo).toBe('Nuevo');
  });

  it('mantiene historial independiente por organigrama y limpia al eliminar empresa', () => {
    const store = new WorkspaceStore(createDefaultWorkspace());
    store.selectNode('asist-com');
    store.updateSelectedNode({ title: 'PRIMER CAMBIO' });
    store.createChartEntry('Segundo organigrama');
    const secondId = store.getSnapshot().activeChart.chartId;
    expect(store.getSnapshot().canUndo).toBe(false);
    store.createCompanyProfile({ name: 'Empresa Temporal' });
    const tempId = store.getSnapshot().activeCompany.companyId;
    store.selectNode('sub-operaciones');
    store.updateSelectedNode({ title: 'CAMBIO TEMPORAL' });
    const tempChartId = store.getSnapshot().activeChart.chartId;

    expect(store.deleteCompanyProfile(tempId).ok).toBe(true);
    store.selectChart(secondId);
    expect(store.getSnapshot().canUndo).toBe(false);
    expect(tempChartId).not.toBe(secondId);
  });

  it('genera identificadores únicos para empresas y organigramas', () => {
    const store = new WorkspaceStore(createDefaultWorkspace());
    store.createCompanyProfile({ name: 'A' });
    const companyA = store.getSnapshot().activeCompany.companyId;
    store.createCompanyProfile({ name: 'B' });
    const companyB = store.getSnapshot().activeCompany.companyId;
    expect(companyA).not.toBe(companyB);

    store.createChartEntry('Uno');
    const chartOne = store.getSnapshot().activeChart.chartId;
    store.createChartEntry('Dos');
    const chartTwo = store.getSnapshot().activeChart.chartId;
    expect(chartOne).not.toBe(chartTwo);
  });
});
