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
  card.className = 'backup-card';

  const label = document.createElement('div');
  label.className = 'backup-meta';
  label.textContent = `${backup.createdAt} · ${backup.reason} · ${backupSizeKb(backup)} KB`;

  const actions = document.createElement('div');
  actions.className = 'backup-actions';

  const downloadBtn = document.createElement('button');
  downloadBtn.type = 'button';
  downloadBtn.className = 'btn btn-accent-soft btn-xs';
  downloadBtn.textContent = 'Descargar';
  downloadBtn.addEventListener('click', onDownload);

  const restoreBtn = document.createElement('button');
  restoreBtn.type = 'button';
  restoreBtn.className = 'btn btn-warning-soft btn-xs';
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
      empty.className = 'empty-list-text';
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
