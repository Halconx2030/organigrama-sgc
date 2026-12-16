import { describe, expect, it } from 'vitest';
import {
  cloneDeep,
  createDefaultWorkspace,
  type MultiCompanyWorkspace,
} from '../../src/domain/index.ts';
import type {
  BackupStorage,
  StoredAutoBackup,
  WorkspaceStorage,
} from '../../src/persistence/indexeddb-storage.ts';
import { WorkspaceStore } from '../../src/state/index.ts';

class FakeBackupStorage implements WorkspaceStorage, BackupStorage {
  public backups: StoredAutoBackup[] = [];
  public savedWorkspaces: MultiCompanyWorkspace[] = [];
  public failBackup = false;
  public failList = false;
  private sequence = 0;

  public loadWorkspace(): Promise<{ workspace: MultiCompanyWorkspace | null; warning: null }> {
    return Promise.resolve({ workspace: null, warning: null });
  }

  public saveWorkspace(workspace: MultiCompanyWorkspace): Promise<string | null> {
    this.savedWorkspaces.push(workspace);
    return Promise.resolve(null);
  }

  public saveAutoBackup(
    reason: string,
    workspace: MultiCompanyWorkspace,
  ): Promise<StoredAutoBackup | null> {
    if (this.failBackup) return Promise.reject(new Error('disco lleno'));
    this.sequence += 1;
    const entry: StoredAutoBackup = {
      backupId: `backup-${String(this.sequence).padStart(4, '0')}`,
      createdAt: new Date(2026, 0, this.sequence + 1).toISOString(),
      reason,
      workspace: cloneDeep(workspace),
    };
    this.backups.push(entry);
    return Promise.resolve(entry);
  }

  public listAutoBackups(): Promise<StoredAutoBackup[]> {
    if (this.failList) return Promise.reject(new Error('lectura bloqueada'));
    return Promise.resolve(this.backups);
  }

  public getAutoBackup(backupId: string): Promise<StoredAutoBackup | null> {
    if (this.failList) return Promise.reject(new Error('lectura bloqueada'));
    return Promise.resolve(this.backups.find((backup) => backup.backupId === backupId) ?? null);
  }
}

class PlainStorage implements WorkspaceStorage {
  public loadWorkspace(): Promise<{ workspace: MultiCompanyWorkspace | null; warning: null }> {
    return Promise.resolve({ workspace: null, warning: null });
  }

  public saveWorkspace(): Promise<string | null> {
    return Promise.resolve(null);
  }
}

describe('state/store respaldos automáticos', () => {
  it('captura copias antes de restaurar base, reemplazar organigrama e importar workspace', async () => {
    const storage = new FakeBackupStorage();
    const store = new WorkspaceStore(createDefaultWorkspace(), storage);

    store.updateSelectedNode({ title: 'TÍTULO EDITADO' });
    await store.flush();
    expect(storage.backups).toHaveLength(0);

    store.resetActiveChartToDefault();
    await store.flush();
    expect(storage.backups).toHaveLength(1);
    expect(storage.backups[0]?.reason).toBe('before-reset');
    const backupTree = storage.backups[0]?.workspace.companies[0]?.charts[0]?.orgTree;
    expect(JSON.stringify(backupTree)).toContain('TÍTULO EDITADO');

    const baseTree = store.getSnapshot().activeChart.orgTree;
    const customTree = { ...cloneDeep(baseTree), title: 'ESTRUCTURA CUSTOM' };
    store.replaceActiveChart(customTree);
    await store.flush();
    expect(storage.backups).toHaveLength(2);
    expect(storage.backups[1]?.reason).toBe('before-replace');
    expect(storage.backups[1]?.workspace.companies[0]?.charts[0]?.orgTree.title).not.toBe(
      'ESTRUCTURA CUSTOM',
    );

    const replacement = createDefaultWorkspace();
    store.replaceWorkspace(replacement);
    await store.flush();
    expect(storage.backups).toHaveLength(3);
    expect(storage.backups[2]?.reason).toBe('before-import');
    expect(storage.savedWorkspaces).toHaveLength(4);
  });

  it('lista, obtiene y restaura respaldos generando una copia previa a la restauración', async () => {
    const storage = new FakeBackupStorage();
    const store = new WorkspaceStore(createDefaultWorkspace(), storage);
    store.updateSelectedNode({ title: 'ANTES DE RESET' });
    await store.flush();
    store.resetActiveChartToDefault();
    await store.flush();

    const backups = await store.listAutoBackups();
    expect(backups).toHaveLength(1);
    const backup = backups[0]!;
    expect(await store.getAutoBackup(backup.backupId)).toEqual(backup);

    const restored = await store.restoreAutoBackup(backup.backupId);
    expect(restored).toEqual({ ok: true, message: 'Respaldo restaurado' });
    await store.flush();
    expect(JSON.stringify(store.getSnapshot().workspace)).toContain('ANTES DE RESET');
    expect(storage.backups).toHaveLength(2);
    expect(storage.backups[1]?.reason).toBe('before-import');

    const missing = await store.restoreAutoBackup('no-existe');
    expect(missing).toEqual({ ok: false, message: 'Respaldo no encontrado.' });
  });

  it('tolera fallos de respaldos y almacenamientos sin soporte', async () => {
    const failing = new FakeBackupStorage();
    failing.failBackup = true;
    const store = new WorkspaceStore(createDefaultWorkspace(), failing);
    store.resetActiveChartToDefault();
    await store.flush();
    expect(failing.savedWorkspaces).toHaveLength(1);
    expect(store.getSnapshot().saveStatus).toBe('saved');
    expect(await store.listAutoBackups()).toEqual([]);

    failing.failBackup = false;
    failing.failList = true;
    expect(await store.listAutoBackups()).toEqual([]);
    expect(await store.getAutoBackup('x')).toBeNull();
    const failedRestore = await store.restoreAutoBackup('x');
    expect(failedRestore.ok).toBe(false);
    expect(failedRestore.message).toBeTruthy();

    const plain = new WorkspaceStore(createDefaultWorkspace(), new PlainStorage());
    expect(await plain.listAutoBackups()).toEqual([]);
    expect(await plain.getAutoBackup('x')).toBeNull();
    const result = await plain.restoreAutoBackup('x');
    expect(result.ok).toBe(false);
    expect(result.message).toBeTruthy();
    const noStorage = new WorkspaceStore(createDefaultWorkspace());
    expect(await noStorage.listAutoBackups()).toEqual([]);
    expect(await noStorage.getAutoBackup('x')).toBeNull();
  });
});
