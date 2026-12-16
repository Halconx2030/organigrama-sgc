import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import diffFixture from '../../../../shared/schemas/diff-fixtures.json' with { type: 'json' };
import {
  createDefaultWorkspace,
  normalizeTree,
  type OrgNode,
  type TreeDiff,
} from '../../src/domain/index.ts';
import type { RevisionStorage, StoredChartRevision } from '../../src/persistence/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import {
  ConfirmModalController,
  RevisionsModalController,
  renderRevisionDiffSummary,
} from '../../src/ui/index.ts';

class FakeRevisionStorage implements RevisionStorage {
  public rows: StoredChartRevision[] = [];

  public addRevision(): Promise<StoredChartRevision | null> {
    return Promise.resolve(null);
  }

  public listRevisions(chartId: string): Promise<StoredChartRevision[]> {
    return Promise.resolve(this.rows.filter((row) => row.chartId === chartId));
  }
}

function makeRevision(
  workspace: ReturnType<typeof createDefaultWorkspace>,
  revisionId: string,
  overrides: Partial<StoredChartRevision> = {},
): StoredChartRevision {
  const chart = workspace.companies[0]!.charts[0]!;
  return {
    revisionId,
    chartId: chart.chartId,
    createdAt: `2026-03-01T00:00:0${revisionId.length % 9}.000Z`,
    version: '04',
    description: `Revisión ${revisionId}`,
    responsible: 'QA',
    revisionDate: '01-03-2026',
    orgTree: chart.orgTree,
    docMeta: chart.docMeta,
    ...overrides,
  };
}

function setup() {
  const workspace = createDefaultWorkspace();
  const store = new WorkspaceStore(workspace);
  const confirmModal = new ConfirmModalController();
  confirmModal.bindEvents();
  const storage = new FakeRevisionStorage();
  let controller: RevisionsModalController | null = null;
  const mount = (rows: StoredChartRevision[]): RevisionsModalController => {
    storage.rows = rows;
    controller = new RevisionsModalController(store, storage, confirmModal);
    controller.bindEvents();
    return controller;
  };
  return {
    workspace,
    store,
    confirmModal,
    storage,
    mount,
    controller: () => controller,
  };
}

describe('ui/revisiones modal', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = INDEX_HTML;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('abre el modal, lista versiones, muestra sin cambios y enfoca el cierre', async () => {
    const { workspace, mount, controller } = setup();
    const revision = makeRevision(workspace, 'rev-1');
    const modalController = mount([revision]);
    await modalController.open();

    const modal = document.getElementById('modal-revisions')!;
    const selector = document.getElementById('selectRevisionBase') as HTMLSelectElement;
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(selector.options).toHaveLength(1);
    expect(selector.value).toBe('rev-1');
    expect(selector.options[0]?.textContent).toContain('01-03-2026 · v04 · Revisión rev-1');
    expect(document.getElementById('revisionDiffSummary')?.textContent).toBe(
      'Sin cambios estructurales entre la versión base y la actual.',
    );
    expect(document.getElementById('btnRestoreRevision')?.hasAttribute('disabled')).toBe(false);
    expect(document.activeElement?.id).toBe('btnCloseRevisionsX');
    expect(controller()).toBe(modalController);
  });

  it('muestra diff coloreado al cambiar de versión base', async () => {
    const { workspace, store, mount } = setup();
    const beforeTree = normalizeTree(diffFixture.before) as OrgNode;
    const afterTree = normalizeTree(diffFixture.after) as OrgNode;
    store.replaceActiveChart(afterTree, store.getSnapshot().activeChart.docMeta);
    const modalController = mount([makeRevision(workspace, 'rev-base', { orgTree: beforeTree })]);
    await modalController.open();

    const summary = document.getElementById('revisionDiffSummary')!;
    const text = summary.textContent ?? '';
    expect(text).toContain('Añadidos: CARGO NUEVO');
    expect(text).toContain('Eliminados: EQUIPO B1, CARGO ELIMINADO');
    expect(text).toContain('Movidos: mover (b → a)');
    expect(text).toContain('Modificados: r (title), a (title, positions, vacancies)');
    expect(summary.querySelector('.text-emerald-700')).not.toBeNull();
    expect(summary.querySelector('.text-rose-700')).not.toBeNull();
    expect(summary.querySelectorAll('.text-amber-700')).toHaveLength(2);

    // Cambiar el selector a un valor inexistente deshabilita la restauración.
    const selector = document.getElementById('selectRevisionBase') as HTMLSelectElement;
    selector.value = 'no-existe';
    selector.dispatchEvent(new Event('change'));
    expect(document.getElementById('btnRestoreRevision')?.hasAttribute('disabled')).toBe(true);
  });

  it('restaura una versión previa tras confirmar y muestra toast', async () => {
    const { store, workspace, mount } = setup();
    const fixtureBefore = normalizeTree(diffFixture.before) as OrgNode;
    const originalTree = normalizeTree(diffFixture.after) as OrgNode;
    store.replaceActiveChart(originalTree, store.getSnapshot().activeChart.docMeta);
    const modalController = mount([
      makeRevision(workspace, 'rev-restore', { orgTree: fixtureBefore }),
    ]);
    await modalController.open();

    document.getElementById('btnRestoreRevision')?.click();
    expect(document.getElementById('modal-revisions')?.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('modal-confirm')?.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('confirmTitle')?.textContent).toBe('Restaurar versión');
    expect(document.getElementById('confirmMessage')?.textContent).toContain('v04');

    document.getElementById('btnConfirmOk')?.click();
    expect(store.getSnapshot().activeChart.orgTree.title).toBe(fixtureBefore.title);
    expect(document.getElementById('toastMsg')?.textContent).toBe('Versión restaurada');
  });

  it('muestra estado vacío, deshabilita restauración y cierra por botones/fondo', async () => {
    const { mount } = setup();
    const modalController = mount([]);
    await modalController.open();
    expect(document.getElementById('revisionDiffSummary')?.textContent).toBe(
      'Aún no hay versiones guardadas para comparar.',
    );
    expect(document.getElementById('btnRestoreRevision')?.hasAttribute('disabled')).toBe(true);
    document.getElementById('btnRestoreRevision')?.click();
    expect(document.getElementById('confirmTitle')?.textContent).not.toBe('Restaurar versión');

    document.getElementById('btnCloseRevisionsX')?.click();
    expect(document.getElementById('modal-revisions')?.classList.contains('hidden')).toBe(true);

    await modalController.open();
    document.getElementById('btnCancelRevisions')?.click();
    expect(document.getElementById('modal-revisions')?.classList.contains('hidden')).toBe(true);

    await modalController.open();
    const modal = document.getElementById('modal-revisions')!;
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);

    await modalController.open();
    modal.querySelector('#revisionsTitle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(false);
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    modalController.close();
    expect(modal.classList.contains('hidden')).toBe(true);

    const openSpy = vi.spyOn(modalController, 'open').mockResolvedValue(undefined);
    document.getElementById('btnOpenRevisions')?.click();
    expect(openSpy).toHaveBeenCalledOnce();
  });

  it('tolera DOM incompleto y resumen con padres nulos y vacío', () => {
    const store = new WorkspaceStore(createDefaultWorkspace());
    const confirmModal = new ConfirmModalController();
    const minimal = new RevisionsModalController(store, new FakeRevisionStorage(), confirmModal);
    const originalHtml = document.documentElement.innerHTML;
    expect(() => minimal.bindEvents()).not.toThrow();
    expect(() => minimal.close()).not.toThrow();
    document.body.innerHTML = '';
    expect(() => minimal.bindEvents()).not.toThrow();
    expect(() => minimal.close()).not.toThrow();
    document.documentElement.innerHTML = originalHtml;

    const container = document.createElement('div');
    const diff: TreeDiff = {
      added: [],
      removed: [],
      moved: [{ id: 'm', fromParent: null, toParent: null }],
      updated: [{ id: 'u', fields: ['title', 'holder'] }],
    };
    renderRevisionDiffSummary(container, diff);
    expect(container.textContent).toContain('Movidos: m (— → —)');
    expect(container.textContent).toContain('Modificados: u (title, holder)');
    expect(container.querySelectorAll('.text-amber-700')).toHaveLength(2);

    renderRevisionDiffSummary(container, {
      added: [],
      removed: [],
      moved: [],
      updated: [],
    });
    expect(container.textContent).toBe(
      'Sin cambios estructurales entre la versión base y la actual.',
    );
  });
});
