import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import { createDefaultWorkspace } from '../../src/domain/index.ts';

interface MemoryStorageOptions {
  failSetPrefix?: string;
  failSetAll?: boolean;
  failGetPrefix?: string;
}

function createMemoryLocalStorage(options: MemoryStorageOptions = {}): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => {
      if (options.failGetPrefix && key.startsWith(options.failGetPrefix)) {
        throw new Error('getItem bloqueado');
      }
      return map.get(key) ?? null;
    },
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      if (
        options.failSetAll ||
        (options.failSetPrefix !== undefined && key.startsWith(options.failSetPrefix))
      ) {
        throw new Error('QuotaExceededError');
      }
      map.set(key, String(value));
    },
  };
}

interface MockDbBehavior {
  get?: () => unknown;
  put?: () => unknown;
  getAll?: () => unknown;
  del?: () => unknown;
  storeExists?: boolean;
  existingStores?: string[];
}

async function loadWithMockDb(behavior: MockDbBehavior = {}) {
  vi.resetModules();
  const createObjectStore = vi.fn();
  const contains = vi.fn((name: string) =>
    behavior.existingStores
      ? behavior.existingStores.includes(name)
      : behavior.storeExists ?? false,
  );
  const upgradeDb = { objectStoreNames: { contains }, createObjectStore };
  const get = vi.fn(() => Promise.resolve(behavior.get ? behavior.get() : undefined));
  const put = vi.fn(() => Promise.resolve(behavior.put ? behavior.put() : undefined));
  const getAll = vi.fn(() => Promise.resolve(behavior.getAll ? behavior.getAll() : []));
  const del = vi.fn(() => Promise.resolve(behavior.del ? behavior.del() : undefined));
  const openDB = vi.fn(
    (_name: string, _version: number, config?: { upgrade?: (db: unknown) => void }) => {
      config?.upgrade?.(upgradeDb);
      return Promise.resolve({ get, put, getAll, delete: del });
    },
  );
  vi.doMock('idb', () => ({ openDB }));
  const mod = await import('../../src/persistence/indexeddb-storage.ts');
  return { mod, openDB, get, put, getAll, del, createObjectStore, contains };
}

describe('persistence/indexeddb-storage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryLocalStorage());
  });

  afterEach(() => {
    vi.doUnmock('idb');
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('crea los object stores durante upgrade solo si no existen', async () => {
    const first = await loadWithMockDb({ storeExists: false });
    await new first.mod.IndexedDbWorkspaceStorage().saveWorkspace(createDefaultWorkspace());
    expect(first.openDB).toHaveBeenCalledWith('sgc_orgchart_db', 4, expect.any(Object));
    expect(first.contains).toHaveBeenCalledWith('workspaces');
    expect(first.contains).toHaveBeenCalledWith('preferences');
    expect(first.contains).toHaveBeenCalledWith('revisions');
    expect(first.contains).toHaveBeenCalledWith('auto_backups');
    expect(first.createObjectStore).toHaveBeenCalledWith('workspaces');
    expect(first.createObjectStore).toHaveBeenCalledWith('preferences');
    expect(first.createObjectStore).toHaveBeenCalledWith('revisions');
    expect(first.createObjectStore).toHaveBeenCalledWith('auto_backups');

    const second = await loadWithMockDb({ storeExists: true });
    await new second.mod.IndexedDbWorkspaceStorage().saveWorkspace(createDefaultWorkspace());
    expect(second.createObjectStore).not.toHaveBeenCalled();

    const partial = await loadWithMockDb({ existingStores: ['workspaces'] });
    await new partial.mod.IndexedDbWorkspaceStorage().saveWorkspace(createDefaultWorkspace());
    expect(partial.createObjectStore).toHaveBeenCalledTimes(3);
    expect(partial.createObjectStore).toHaveBeenCalledWith('preferences');
    expect(partial.createObjectStore).toHaveBeenCalledWith('revisions');
    expect(partial.createObjectStore).toHaveBeenCalledWith('auto_backups');
  });

  it('lista revisiones válidas ordenadas por gráfico y tolera datos dañados', async () => {
    const workspace = createDefaultWorkspace();
    const chart = workspace.companies[0]!.charts[0]!;
    const base = {
      chartId: chart.chartId,
      version: '04',
      description: 'Base',
      responsible: 'QA',
      revisionDate: '01-03-2026',
      orgTree: chart.orgTree,
      docMeta: chart.docMeta,
    };
    const loaded = await loadWithMockDb({
      getAll: () => [
        { ...base, revisionId: 'rev-b', createdAt: '2026-03-02T00:00:00.000Z' },
        { ...base, revisionId: 'rev-a', createdAt: '2026-03-01T00:00:00.000Z' },
        { ...base, revisionId: '', createdAt: '2026-03-03T00:00:00.000Z' },
        { ...base, revisionId: 'rev-x', chartId: 'otro', createdAt: '2026-03-01T00:00:00.000Z' },
        { ...base, revisionId: 'rev-min', createdAt: '' , description: 42, version: null },
        null,
      ],
    });
    const storage = new loaded.mod.IndexedDbWorkspaceStorage();
    const revisions = await storage.listRevisions(chart.chartId);
    expect(revisions.map((revision) => revision.revisionId)).toEqual([
      'rev-min',
      'rev-a',
      'rev-b',
    ]);
    expect(revisions[0]!.description).toBe('');
    expect(revisions[0]!.version).toBe('');
    expect(revisions[0]!.orgTree.id).toBe(chart.orgTree.id);

    const failing = await loadWithMockDb({
      getAll: () => {
        throw new Error('IDB caído');
      },
    });
    await expect(
      new failing.mod.IndexedDbWorkspaceStorage().listRevisions(chart.chartId),
    ).resolves.toEqual([]);
  });

  it('agrega revisiones deduplicadas, poda a 30 y tolera fallos de almacenamiento', async () => {
    const workspace = createDefaultWorkspace();
    const chart = workspace.companies[0]!.charts[0]!;
    const input = {
      chartId: chart.chartId,
      version: chart.docMeta.version,
      description: 'Snapshot',
      responsible: 'QA',
      revisionDate: chart.docMeta.date,
      orgTree: chart.orgTree,
      docMeta: chart.docMeta,
    };

    const created = await loadWithMockDb();
    const createdStorage = new created.mod.IndexedDbWorkspaceStorage();
    const entry = await createdStorage.addRevision(input);
    expect(entry).not.toBeNull();
    expect(entry?.revisionId).toMatch(/^rev-\d{13}-\d{4}$/);
    expect(entry?.createdAt).toBeTruthy();
    expect(created.put).toHaveBeenCalledWith('revisions', entry, entry?.revisionId);
    expect(created.del).not.toHaveBeenCalled();

    const duplicate = await loadWithMockDb({
      getAll: () => [entry],
    });
    await expect(
      new duplicate.mod.IndexedDbWorkspaceStorage().addRevision(input),
    ).resolves.toBeNull();
    expect(duplicate.put).not.toHaveBeenCalled();

    const existing = Array.from({ length: 30 }, (_, idx) => ({
      ...entry,
      revisionId: `rev-000-${String(idx).padStart(4, '0')}`,
      createdAt: `2026-01-${String(idx + 1).padStart(2, '0')}T00:00:00.000Z`,
      description: `Anterior ${idx}`,
      orgTree: { ...entry!.orgTree, title: `ANTERIOR ${idx}` },
    }));
    const pruned = await loadWithMockDb({ getAll: () => existing });
    const prunedEntry = await new pruned.mod.IndexedDbWorkspaceStorage().addRevision(input);
    expect(prunedEntry).not.toBeNull();
    expect(pruned.del).toHaveBeenCalledTimes(1);
    expect(pruned.del).toHaveBeenCalledWith('revisions', existing[0]!.revisionId);

    const failingPut = await loadWithMockDb({
      put: () => {
        throw new Error('IDB bloqueado');
      },
    });
    await expect(
      new failingPut.mod.IndexedDbWorkspaceStorage().addRevision(input),
    ).resolves.toBeNull();
  });

  it('carga y guarda preferencias de UI en IndexedDB con tolerancia a fallos', async () => {
    const stored = await loadWithMockDb({ get: () => ({ onboardingDismissed: true }) });
    const storage = new stored.mod.IndexedDbWorkspaceStorage();
    await expect(storage.loadPreferences()).resolves.toEqual({ onboardingDismissed: true });
    expect(stored.get).toHaveBeenCalledWith('preferences', 'ui_preferences');

    const empty = await loadWithMockDb({ get: () => null });
    await expect(new empty.mod.IndexedDbWorkspaceStorage().loadPreferences()).resolves.toEqual({
      onboardingDismissed: false,
    });

    const invalid = await loadWithMockDb({ get: () => ({ onboardingDismissed: 'yes' }) });
    await expect(new invalid.mod.IndexedDbWorkspaceStorage().loadPreferences()).resolves.toEqual({
      onboardingDismissed: false,
    });

    const failingRead = await loadWithMockDb({
      get: () => {
        throw new Error('IDB caído');
      },
    });
    await expect(new failingRead.mod.IndexedDbWorkspaceStorage().loadPreferences()).resolves.toEqual({
      onboardingDismissed: false,
    });

    const saved = await loadWithMockDb();
    const saveStorage = new saved.mod.IndexedDbWorkspaceStorage();
    await saveStorage.savePreferences({ onboardingDismissed: true });
    expect(saved.put).toHaveBeenCalledWith(
      'preferences',
      { onboardingDismissed: true },
      'ui_preferences',
    );

    const failingWrite = await loadWithMockDb({
      put: () => {
        throw new Error('IDB bloqueado');
      },
    });
    await expect(
      new failingWrite.mod.IndexedDbWorkspaceStorage().savePreferences({ onboardingDismissed: true }),
    ).resolves.toBeUndefined();
  });

  it('carga un workspace válido almacenado en IndexedDB sin migrar', async () => {
    const stored = createDefaultWorkspace();
    const { mod, get, put } = await loadWithMockDb({ get: () => stored });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(get).toHaveBeenCalledWith('workspaces', 'active_workspace');
    expect(loaded.warning).toBeNull();
    expect(loaded.workspace?.companies[0]?.name).toBe('Mi Empresa');
    expect(put).not.toHaveBeenCalled();
  });

  it('migra respaldo v1 cuando IndexedDB no tiene datos y persiste el resultado', async () => {
    localStorage.setItem('sgc_orgchart_v1', JSON.stringify(goldenTrees.legacyV1Doc));
    const { mod, put } = await loadWithMockDb({ get: () => undefined });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded.warning).toBeNull();
    expect(loaded.workspace?.companies[0]?.name).toBe('Empresa Legada S.A.');
    expect(put).toHaveBeenCalledOnce();
  });

  it('devuelve workspace nulo sin advertencia cuando no hay datos ni respaldo', async () => {
    const { mod } = await loadWithMockDb({ get: () => null });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded).toEqual({ workspace: null, warning: null });
  });

  it('advierte cuando el respaldo v1 es JSON inválido o no contiene un árbol válido', async () => {
    localStorage.setItem('sgc_orgchart_v1', '{roto');
    const invalidJson = await loadWithMockDb({ get: () => undefined });
    const first = await new invalidJson.mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(first.workspace).toBeNull();
    expect(first.warning).toContain('Respaldo local dañado');

    localStorage.setItem('sgc_orgchart_v1', JSON.stringify({ foo: 'bar' }));
    const invalidShape = await loadWithMockDb({ get: () => undefined });
    const second = await new invalidShape.mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(second.workspace).toBeNull();
    expect(second.warning).toContain('El respaldo local v1 no se pudo interpretar');
  });

  it('recupera respaldo local cuando el workspace de IndexedDB está dañado y lo advierte', async () => {
    localStorage.setItem('sgc_orgchart_v1', JSON.stringify(goldenTrees.legacyV1Doc));
    const { mod } = await loadWithMockDb({
      get: () => ({ schemaVersion: 2, companies: [] }),
    });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded.workspace?.companies[0]?.name).toBe('Empresa Legada S.A.');
    expect(loaded.warning).toContain('dañado');
    expect(loaded.warning).toContain('Se recuperó el respaldo local anterior.');
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    const corruptKey = keys.find((key) => key?.startsWith('sgc_orgchart_corrupt_'));
    expect(corruptKey).toBeTruthy();
    expect(localStorage.getItem(corruptKey!)).toBe(JSON.stringify({ schemaVersion: 2, companies: [] }));
  });

  it('conserva literalmente un respaldo dañado que era texto plano', async () => {
    const { mod } = await loadWithMockDb({ get: () => 'payload-dañado' });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded.workspace).toBeNull();
    expect(loaded.warning).toContain('Se cargó la estructura base.');
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    const corruptKey = keys.find((key) => key?.startsWith('sgc_orgchart_corrupt_'));
    expect(localStorage.getItem(corruptKey!)).toBe('payload-dañado');
  });

  it('advierte cuando el respaldo dañado no se puede copiar a localStorage', async () => {
    vi.stubGlobal(
      'localStorage',
      createMemoryLocalStorage({ failSetPrefix: 'sgc_orgchart_corrupt_' }),
    );
    const { mod } = await loadWithMockDb({ get: () => ({ schemaVersion: 2, companies: [] }) });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded.workspace).toBeNull();
    expect(loaded.warning).toContain('no se pudo conservar una copia local');
  });

  it('guarda en IndexedDB y usa fallback localStorage si put falla o no hay espacio', async () => {
    const workspace = createDefaultWorkspace();

    const ok = await loadWithMockDb();
    const okStorage = new ok.mod.IndexedDbWorkspaceStorage();
    expect(await okStorage.saveWorkspace(workspace)).toBeNull();
    expect(ok.put).toHaveBeenCalledWith('workspaces', workspace, 'active_workspace');

    const putFails = await loadWithMockDb({
      put: () => {
        throw new Error('IDB bloqueado');
      },
    });
    const fallbackStorage = new putFails.mod.IndexedDbWorkspaceStorage();
    expect(await fallbackStorage.saveWorkspace(workspace)).toBeNull();
    expect(localStorage.getItem('sgc_orgchart_v2_fallback')).toBe(JSON.stringify(workspace));

    vi.stubGlobal('localStorage', createMemoryLocalStorage({ failSetAll: true }));
    const fullStorage = new putFails.mod.IndexedDbWorkspaceStorage();
    expect(await fullStorage.saveWorkspace(workspace)).toBe(
      'No se pudo guardar en el navegador (espacio insuficiente). Usa Guardar JSON.',
    );
  });

  it('carga el fallback v2 válido cuando IndexedDB lanza un error', async () => {
    const workspace = createDefaultWorkspace();
    const updatedWorkspace = {
      ...workspace,
      companies: workspace.companies.map((company, index) =>
        index === 0 ? { ...company, name: 'Fallback Válido' } : company,
      ),
    };
    localStorage.setItem('sgc_orgchart_v2_fallback', JSON.stringify(updatedWorkspace));

    const { mod } = await loadWithMockDb({
      get: () => {
        throw new Error('IndexedDB caído');
      },
    });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded.warning).toBeNull();
    expect(loaded.workspace?.companies[0]?.name).toBe('Fallback Válido');
  });

  it('sanea el fallback v2 dañado y luego intenta migrar el respaldo legado', async () => {
    localStorage.setItem('sgc_orgchart_v2_fallback', JSON.stringify({ schemaVersion: 2, companies: [] }));
    localStorage.setItem('sgc_orgchart_v1', JSON.stringify(goldenTrees.legacyV1Doc));
    const { mod } = await loadWithMockDb({
      get: () => {
        throw new Error('IndexedDB caído');
      },
    });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded.workspace?.companies[0]?.name).toBe('Empresa Legada S.A.');
    expect(loaded.warning).toContain('dañado');
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    expect(keys.some((key) => key?.startsWith('sgc_orgchart_corrupt_'))).toBe(true);
  });

  it('devuelve advertencia del fallback dañado sin respaldo legado', async () => {
    localStorage.setItem('sgc_orgchart_v2_fallback', JSON.stringify({ schemaVersion: 2, companies: [] }));
    const { mod } = await loadWithMockDb({
      get: () => {
        throw new Error('IndexedDB caído');
      },
    });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded.workspace).toBeNull();
    expect(loaded.warning).toContain('dañado');
  });

  it('advierte cuando el respaldo legado del fallback es inválido o no parseable', async () => {
    const failGet = () => {
      throw new Error('IndexedDB caído');
    };

    localStorage.setItem('sgc_orgchart_v1', JSON.stringify({ foo: 'bar' }));
    const invalidShape = await loadWithMockDb({ get: failGet });
    const first = await new invalidShape.mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(first.workspace).toBeNull();
    expect(first.warning).toContain('El respaldo local no se pudo interpretar');

    localStorage.setItem('sgc_orgchart_v1', '{roto');
    const invalidJson = await loadWithMockDb({ get: failGet });
    const second = await new invalidJson.mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(second.workspace).toBeNull();
    expect(second.warning).toContain('Respaldo local dañado');
  });

  it('conserva advertencia previa si además falla el parseo del legado', async () => {
    localStorage.setItem('sgc_orgchart_v2_fallback', JSON.stringify({ schemaVersion: 2, companies: [] }));
    localStorage.setItem('sgc_orgchart_v1', '{roto');
    const { mod } = await loadWithMockDb({
      get: () => {
        throw new Error('IndexedDB caído');
      },
    });
    const loaded = await new mod.IndexedDbWorkspaceStorage().loadWorkspace();
    expect(loaded.workspace).toBeNull();
    expect(loaded.warning).toContain('dañado');
  });

  it('normaliza y sanea entradas arbitrarias de workspace v2', async () => {
    const { mod } = await loadWithMockDb();
    const { normalizeWorkspaceV2 } = mod;

    expect(normalizeWorkspaceV2(null)).toBeNull();
    expect(normalizeWorkspaceV2([])).toBeNull();
    expect(normalizeWorkspaceV2({ schemaVersion: 1, companies: [] })).toBeNull();
    expect(normalizeWorkspaceV2({ schemaVersion: 2, companies: 'no' })).toBeNull();

    const raw = {
      schemaVersion: 2,
      activeCompanyId: '   ',
      activeChartId: 'chart-inexistente',
      companies: [
        null,
        { charts: 'no-es-array' },
        {
          companyId: '   ',
          name: '',
          taxId: 123,
          defaultLogoText: '',
          defaultLogoImage: 'http://no-es-data',
          theme: { primaryColor: 'invalido' },
          charts: [
            'basura',
            null,
            { orgTree: { id: 'sin-titulo' } },
            {
              orgTree: { id: 'root', title: '  CARGO  ' },
            },
            {
              chartId: '  chart-a  ',
              name: '  Organigrama A  ',
              updatedAt: '   ',
              orgTree: { id: 'root-2', title: 'OTRO' },
              docMeta: {},
            },
            {
              chartId: 'chart-a',
              name: 'Duplicado',
              updatedAt: '2026-01-01',
              orgTree: { id: 'root-3', title: 'TERCERO' },
              docMeta: {},
            },
            {
              chartId: 'chart-a',
              name: 'Tercer duplicado',
              updatedAt: '2026-01-02',
              orgTree: { id: 'root-4', title: 'CUARTO' },
              docMeta: {},
            },
          ],
        },
        {
          companyId: 'company-1',
          name: 'Duplicada',
          taxId: '76.123.456-7',
          defaultLogoText: 'Logo',
          defaultLogoImage: 'data:image/png;base64,AAAA',
          charts: [
            {
              chartId: 'chart-b',
              name: 'Organigrama B',
              updatedAt: '2026-02-01',
              orgTree: { id: 'root-b', title: 'ROOT B' },
            },
          ],
        },
        {
          companyId: 'company-1',
          name: 'Tercera',
          charts: [
            {
              chartId: 'chart-b',
              name: 'Organigrama C',
              updatedAt: '2026-02-02',
              orgTree: { id: 'root-c', title: 'ROOT C' },
            },
          ],
        },
      ],
    };

    const normalized = normalizeWorkspaceV2(raw);
    expect(normalized).not.toBeNull();
    expect(normalized?.activeCompanyId).toBe('company-3');
    expect(normalized?.activeChartId).toBe('chart-4');
    expect(normalized?.companies).toHaveLength(3);

    const first = normalized!.companies[0]!;
    expect(first.companyId).toBe('company-3');
    expect(first.name).toBe('Empresa 3');
    expect(first.taxId).toBe('');
    expect(first.defaultLogoText).toBe('Empresa 3');
    expect(first.defaultLogoImage).toBe('');
    expect(first.theme.primaryColor).toBe('#bce3fa');
    expect(first.charts).toHaveLength(4);

    const chartIds = first.charts.map((chart) => chart.chartId);
    expect(chartIds[0]).toBe('chart-4');
    expect(new Set(chartIds).size).toBe(chartIds.length);
    expect(chartIds[1]).toBe('chart-a');
    expect(chartIds[2]).toBe('chart-a-2');
    expect(chartIds[3]).toBe('chart-a-3');

    const firstChart = first.charts[0]!;
    expect(firstChart.name).toBe('Organigrama 4');
    expect(firstChart.orgTree.title).toBe('CARGO');
    expect(firstChart.updatedAt.length).toBeGreaterThan(0);

    const namedChart = first.charts[1]!;
    expect(namedChart.name).toBe('Organigrama A');
    expect(namedChart.orgTree.id).toBe('root-2');
    expect(first.charts[2]!.name).toBe('Duplicado');

    const second = normalized!.companies[1]!;
    expect(second.companyId).toBe('company-1');
    expect(second.taxId).toBe('76.123.456-7');
    expect(second.defaultLogoImage).toBe('data:image/png;base64,AAAA');
    expect(second.charts[0]!.docMeta.logo).toBeTruthy();

    const third = normalized!.companies[2]!;
    expect(third.companyId).toBe('company-1-2');
    expect(third.charts[0]!.chartId).toBe('chart-b-2');
  });

  it('mantiene companyId y chartId activos cuando existen en el workspace', async () => {
    const { mod } = await loadWithMockDb();
    const tree = { id: 'root', title: 'ROOT' };
    const workspace = {
      schemaVersion: 2,
      activeCompanyId: 'company-b',
      activeChartId: 'chart-b',
      companies: [
        {
          companyId: 'company-a',
          name: 'A',
          taxId: '',
          defaultLogoText: 'A',
          defaultLogoImage: '',
          charts: [
            { chartId: 'chart-a', name: 'A1', updatedAt: '2026-01-01', orgTree: tree },
            { chartId: 'chart-a', name: 'A2', updatedAt: '2026-01-01', orgTree: tree },
          ],
        },
        {
          companyId: 'company-b',
          name: 'B',
          taxId: '',
          defaultLogoText: 'B',
          defaultLogoImage: '',
          charts: [{ chartId: 'chart-b', name: 'B1', updatedAt: '2026-01-01', orgTree: tree }],
        },
      ],
    };

    const normalized = mod.normalizeWorkspaceV2(workspace);
    expect(normalized).not.toBeNull();
    expect(normalized?.activeCompanyId).toBe('company-b');
    expect(normalized?.activeChartId).toBe('chart-b');
    expect(normalized?.companies[0]?.charts[1]?.chartId).toBe('chart-a-2');

    const chartFromOtherCompany = mod.normalizeWorkspaceV2({
      ...workspace,
      activeChartId: 'chart-a',
    });
    expect(chartFromOtherCompany?.activeChartId).toBe('chart-b');
  });
});
