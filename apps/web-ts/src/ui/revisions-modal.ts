import { cloneDeep, diffTrees, type TreeDiff } from '../domain/index.ts';
import type { RevisionStorage, StoredChartRevision } from '../persistence/indexeddb-storage.ts';
import type { WorkspaceStore } from '../state/index.ts';
import type { ConfirmModalController } from './confirm-modal.ts';
import { closeDialog, openDialog, trapDialogFocus } from './dialog-a11y.ts';
import { showToast } from './toast.ts';

function appendSummaryRow(container: HTMLElement, text: string, classes: string): void {
  const row = document.createElement('p');
  row.className = classes;
  row.textContent = text;
  container.appendChild(row);
}

/**
 * Renderiza el resumen visual y coloreado del diff estructural entre dos versiones.
 */
export function renderRevisionDiffSummary(container: HTMLElement, diff: TreeDiff): void {
  container.innerHTML = '';
  if (
    diff.added.length === 0 &&
    diff.removed.length === 0 &&
    diff.moved.length === 0 &&
    diff.updated.length === 0
  ) {
    appendSummaryRow(
      container,
      'Sin cambios estructurales entre la versión base y la actual.',
      'diff-row diff-none text-xs text-slate-600',
    );
    return;
  }
  if (diff.added.length > 0) {
    appendSummaryRow(
      container,
      `Añadidos: ${diff.added.map((node) => node.title).join(', ')}`,
      'diff-row diff-added text-xs font-medium text-emerald-700',
    );
  }
  if (diff.removed.length > 0) {
    appendSummaryRow(
      container,
      `Eliminados: ${diff.removed.map((node) => node.title).join(', ')}`,
      'diff-row diff-removed text-xs font-medium text-rose-700',
    );
  }
  if (diff.moved.length > 0) {
    const movedText = diff.moved
      .map((item) => `${item.id} (${item.fromParent ?? '—'} → ${item.toParent ?? '—'})`)
      .join(', ');
    appendSummaryRow(
      container,
      `Movidos: ${movedText}`,
      'diff-row diff-moved text-xs font-medium text-amber-700',
    );
  }
  if (diff.updated.length > 0) {
    const updatedText = diff.updated
      .map((item) => `${item.id} (${item.fields.join(', ')})`)
      .join(', ');
    appendSummaryRow(
      container,
      `Modificados: ${updatedText}`,
      'diff-row diff-updated text-xs font-medium text-amber-700',
    );
  }
}

/**
 * Controlador del modal "Comparar versiones": carga revisiones persistidas,
 * muestra el diff contra el organigrama actual y permite restaurar una versión.
 */
export class RevisionsModalController {
  private revisions: StoredChartRevision[] = [];

  public constructor(
    private readonly store: WorkspaceStore,
    private readonly revisionStorage: RevisionStorage,
    private readonly confirmModal: ConfirmModalController,
  ) {}

  public bindEvents(): void {
    document.getElementById('btnOpenRevisions')?.addEventListener('click', () => {
      void this.open();
    });
    document.getElementById('btnCloseRevisionsX')?.addEventListener('click', () => this.close());
    document.getElementById('btnCancelRevisions')?.addEventListener('click', () => this.close());
    document
      .getElementById('btnRestoreRevision')
      ?.addEventListener('click', () => this.requestRestore());
    document
      .getElementById('selectRevisionBase')
      ?.addEventListener('change', () => this.renderDiff());
    const modal = document.getElementById('modal-revisions');
    modal?.addEventListener('click', (event) => {
      if (event.target === modal) this.close();
    });
    modal?.addEventListener('keydown', (event) => trapDialogFocus(modal, event));
  }

  public async open(): Promise<void> {
    const chartId = this.store.getSnapshot().activeChart.chartId;
    this.revisions = await this.revisionStorage.listRevisions(chartId);
    const selector = document.getElementById('selectRevisionBase') as HTMLSelectElement | null;
    if (selector) {
      selector.innerHTML = '';
      for (const revision of this.revisions) {
        const option = document.createElement('option');
        option.value = revision.revisionId;
        option.textContent = `${revision.revisionDate} · v${revision.version} · ${revision.description}`;
        selector.appendChild(option);
      }
      const latest = this.revisions[this.revisions.length - 1];
      selector.value = latest ? latest.revisionId : '';
    }
    this.renderDiff();
    openDialog(document.getElementById('modal-revisions'), {
      labelledBy: 'revisionsTitle',
      initialFocus: document.getElementById('btnCloseRevisionsX'),
    });
  }

  public close(): void {
    closeDialog(document.getElementById('modal-revisions'));
  }

  private renderDiff(): void {
    const container = document.getElementById('revisionDiffSummary');
    const restoreBtn = document.getElementById('btnRestoreRevision') as HTMLButtonElement | null;
    const selected = this.selectedRevision();
    if (restoreBtn) restoreBtn.disabled = selected === null;
    if (!container) return;
    if (!selected) {
      container.innerHTML = '';
      appendSummaryRow(
        container,
        'Aún no hay versiones guardadas para comparar.',
        'diff-row diff-none text-xs text-slate-600',
      );
      return;
    }
    renderRevisionDiffSummary(
      container,
      diffTrees(selected.orgTree, this.store.getSnapshot().activeChart.orgTree),
    );
  }

  private selectedRevision(): StoredChartRevision | null {
    const selector = document.getElementById('selectRevisionBase') as HTMLSelectElement | null;
    if (!selector) return null;
    return this.revisions.find((revision) => revision.revisionId === selector.value) ?? null;
  }

  private requestRestore(): void {
    const base = this.selectedRevision();
    if (!base) return;
    this.close();
    this.confirmModal.open(
      'Restaurar versión',
      `¿Deseas restaurar la versión del ${base.revisionDate} (v${base.version})? Podrás deshacer el cambio.`,
      () => {
        this.store.replaceActiveChart(cloneDeep(base.orgTree), cloneDeep(base.docMeta));
        showToast('Versión restaurada');
      },
    );
  }
}
