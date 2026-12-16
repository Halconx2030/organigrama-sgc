import { describe, expect, it, vi } from 'vitest';
import { createDefaultWorkspace, type MultiCompanyWorkspace } from '../../src/domain/index.ts';
import type {
  RevisionInput,
  RevisionStorage,
  StoredChartRevision,
  WorkspaceStorage,
} from '../../src/persistence/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';

class RevisionWorkspaceStorage implements WorkspaceStorage, RevisionStorage {
  public readonly saved: MultiCompanyWorkspace[] = [];
  public readonly revisions: RevisionInput[] = [];
  public failRevisions = false;
  public loadWorkspaceValue: MultiCompanyWorkspace | null;

  public constructor(loadWorkspaceValue: MultiCompanyWorkspace | null = createDefaultWorkspace()) {
    this.loadWorkspaceValue = loadWorkspaceValue;
  }

  public loadWorkspace(): Promise<{ workspace: MultiCompanyWorkspace | null; warning: string | null }> {
    return Promise.resolve({ workspace: this.loadWorkspaceValue, warning: null });
  }

  public saveWorkspace(workspace: MultiCompanyWorkspace): Promise<string | null> {
    this.saved.push(workspace);
    return Promise.resolve(null);
  }

  public addRevision(input: RevisionInput): Promise<StoredChartRevision | null> {
    if (this.failRevisions) return Promise.reject(new Error('revisiones caídas'));
    this.revisions.push(input);
    return Promise.resolve(null);
  }

  public listRevisions(_chartId: string): Promise<StoredChartRevision[]> {
    return Promise.resolve([]);
  }
}

describe('state/store revisiones persistidas', () => {
  it('captura una revisión base al inicializar y otra al guardar cambios', async () => {
    const storage = new RevisionWorkspaceStorage();
    const store = new WorkspaceStore(undefined, storage);
    await store.initialize();
    expect(storage.revisions).toHaveLength(1);
    const baseline = storage.revisions[0]!;
    const chart = store.getSnapshot().activeChart;
    expect(baseline.chartId).toBe(chart.chartId);
    expect(baseline.version).toBe(chart.docMeta.version);
    expect(baseline.orgTree).toEqual(chart.orgTree);
    expect(baseline.orgTree).not.toBe(chart.orgTree);

    store.updateSelectedNode({ title: 'CARGO REVISADO' });
    await store.flush();
    expect(storage.saved).toHaveLength(1);
    expect(storage.revisions).toHaveLength(2);
    expect(JSON.stringify(storage.revisions[1]!.orgTree)).toContain('CARGO REVISADO');
  });

  it('usa metadatos de respaldo cuando el documento no tiene historial de versiones', async () => {
    const workspace = createDefaultWorkspace();
    const stripped = {
      ...workspace,
      companies: workspace.companies.map((company) => ({
        ...company,
        charts: company.charts.map((entry) => ({
          ...entry,
          docMeta: { ...entry.docMeta, versions: [] },
        })),
      })),
    };
    const storage = new RevisionWorkspaceStorage(stripped);
    const store = new WorkspaceStore(undefined, storage);
    await store.initialize();
    expect(storage.revisions[0]).toMatchObject({
      description: 'Cambio guardado',
      responsible: stripped.companies[0]!.charts[0]!.docMeta.reviewedBy,
      revisionDate: stripped.companies[0]!.charts[0]!.docMeta.date,
    });
  });

  it('tolera fallos de revisiones sin afectar el estado de guardado', async () => {
    const storage = new RevisionWorkspaceStorage();
    storage.failRevisions = true;
    const warn = vi.fn();
    const store = new WorkspaceStore(undefined, storage);
    store.setSaveErrorHandler(warn);
    await expect(store.initialize()).resolves.toBeNull();
    store.updateSelectedNode({ title: 'OTRO' });
    await store.flush();
    expect(store.getSnapshot().saveStatus).toBe('saved');
    expect(warn).not.toHaveBeenCalled();
  });
});
