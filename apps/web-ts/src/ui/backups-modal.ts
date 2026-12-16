import { triggerBlobDownload } from '../exporters/index.ts';
import { serializeWorkspaceV2 } from '../persistence/index.ts';
import type { StoredAutoBackup } from '../persistence/indexeddb-storage.ts';
import type { WorkspaceStore } from '../state/index.ts';
import type { ConfirmModalController } from './confirm-modal.ts';
import { closeDialog, openDialog, trapDialogFocus } from './dialog-a11y.ts';
import { showToast } from './toast.ts';

function backupSizeKb(backup: StoredAutoBackup): number {
  const payload = serializeWorkspaceV2(backup.workspace);
  return Math.max(1, Math.round(payload.length / 1024));
}

function buildBackupRow(
  backup: StoredAutoBackup,
  onDownload: () => void,
  onRestore: () => void,
): HTMLElement {
  const card = document.createElement('div');
  card.className =
    'flex items-center justify-between gap-2 p-2 rounded border border-slate-200 bg-slate-50';

  const label = document.createElement('div');
  label.className = 'text-[11px] text-slate-700 min-w-0';
  label.textContent = `${backup.createdAt} · ${backup.reason} · ${backupSizeKb(backup)} KB`;

  const actions = document.createElement('div');
  actions.className = 'flex items-center gap-1.5 shrink-0';

  const downloadBtn = document.createElement('button');
  downloadBtn.type = 'button';
  downloadBtn.className =
    'px-2 py-1 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded font-semibold';
  downloadBtn.textContent = 'Descargar';
  downloadBtn.addEventListener('click', onDownload);

  const restoreBtn = document.createElement('button');
  restoreBtn.type = 'button';
  restoreBtn.className =
    'px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded font-semibold';
  restoreBtn.textContent = 'Restaurar';
  restoreBtn.addEventListener('click', onRestore);

  actions.appendChild(downloadBtn);
  actions.appendChild(restoreBtn);
  card.appendChild(label);
  card.appendChild(actions);
  return card;
}

/**
 * Controlador del modal "Respaldos automáticos": lista copias guardadas antes de
 * operaciones destructivas y permite descargarlas o restaurarlas con confirmación.
 */
export class BackupsModalController {
  public constructor(
    private readonly store: WorkspaceStore,
    private readonly confirmModal: ConfirmModalController,
  ) {}

  public bindEvents(): void {
    document.getElementById('btnOpenBackups')?.addEventListener('click', () => {
      void this.open();
    });
    document.getElementById('btnCloseBackupsX')?.addEventListener('click', () => this.close());
    document.getElementById('btnCancelBackups')?.addEventListener('click', () => this.close());
    const modal = document.getElementById('modal-backups');
    modal?.addEventListener('click', (event) => {
      if (event.target === modal) this.close();
    });
    modal?.addEventListener('keydown', (event) => trapDialogFocus(modal, event));
  }

  public async open(): Promise<void> {
    const backups = await this.store.listAutoBackups();
    this.renderList(backups);
    openDialog(document.getElementById('modal-backups'), {
      labelledBy: 'backupsTitle',
      initialFocus: document.getElementById('btnCloseBackupsX'),
    });
  }

  public close(): void {
    closeDialog(document.getElementById('modal-backups'));
  }

  private downloadBackup(backup: StoredAutoBackup): void {
    const payload = serializeWorkspaceV2(backup.workspace);
    triggerBlobDownload(
      new Blob([payload], { type: 'application/json;charset=utf-8' }),
      `respaldo_${backup.backupId}.sgc-workspace.json`,
    );
    showToast('Respaldo descargado');
  }

  private requestRestore(backup: StoredAutoBackup): void {
    this.close();
    this.confirmModal.open(
      'Restaurar respaldo',
      `¿Deseas restaurar el respaldo automático del ${backup.createdAt}?`,
      () => {
        void this.store.restoreAutoBackup(backup.backupId).then((res) => {
          if (res.message) showToast(res.message);
        });
      },
    );
  }

  private renderList(backups: readonly StoredAutoBackup[]): void {
    const container = document.getElementById('backupsList');
    if (!container) return;
    container.innerHTML = '';
    if (backups.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-slate-600';
      empty.textContent = 'Aún no hay respaldos automáticos.';
      container.appendChild(empty);
      return;
    }
    for (const backup of backups) {
      container.appendChild(
        buildBackupRow(
          backup,
          () => this.downloadBackup(backup),
          () => this.requestRestore(backup),
        ),
      );
    }
  }
}
