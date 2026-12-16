import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import type { StoredAutoBackup } from '../../src/persistence/indexeddb-storage.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import {
  BackupsModalController,
  ConfirmModalController,
} from '../../src/ui/index.ts';

function makeBackup(backupId: string, reason: string, createdAt: string): StoredAutoBackup {
  return { backupId, createdAt, reason, workspace: createDefaultWorkspace() };
}

function mount(backups: StoredAutoBackup[]) {
  const store = new WorkspaceStore(createDefaultWorkspace());
  const listSpy = vi.spyOn(store, 'listAutoBackups').mockResolvedValue(backups);
  const getSpy = vi
    .spyOn(store, 'getAutoBackup')
    .mockImplementation((backupId) =>
      Promise.resolve(backups.find((item) => item.backupId === backupId) ?? null),
    );
  const restoreSpy = vi
    .spyOn(store, 'restoreAutoBackup')
    .mockResolvedValue({ ok: true, message: 'Respaldo restaurado' });
  const confirmModal = new ConfirmModalController();
  confirmModal.bindEvents();
  const controller = new BackupsModalController(store, confirmModal);
  controller.bindEvents();
  return { store, listSpy, getSpy, restoreSpy, confirmModal, controller };
}

function buttonsIn(root: ParentNode, text: string): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(
    (button) => button.textContent?.trim() === text,
  );
}

describe('ui/backups-modal', () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    document.documentElement.innerHTML = INDEX_HTML;
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:respaldo'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.documentElement.innerHTML = '';
  });

  it('muestra estado vacío cuando no existen respaldos', async () => {
    const { controller } = mount([]);
    await controller.open();
    const modal = document.getElementById('modal-backups') as HTMLElement;
    const list = document.getElementById('backupsList') as HTMLElement;
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(list.textContent).toContain('Aún no hay respaldos automáticos.');
    expect(buttonsIn(list, 'Descargar')).toHaveLength(0);
    expect(buttonsIn(list, 'Restaurar')).toHaveLength(0);
  });

  it('lista respaldos, descarga el JSON y muestra la notificación', async () => {
    const backup = makeBackup('backup-0001', 'before-reset', '2026-12-16T10:00:00.000Z');
    const { controller } = mount([backup]);
    await controller.open();
    const list = document.getElementById('backupsList') as HTMLElement;
    expect(list.textContent).toContain('before-reset');
    expect(list.textContent).toContain('2026-12-16T10:00:00.000Z');
    expect(list.textContent).toMatch(/\d+ KB/);

    const download = buttonsIn(list, 'Descargar')[0];
    expect(download).toBeDefined();
    download?.click();
    expect(clickSpy).toHaveBeenCalled();
    expect(document.getElementById('toastMsg')?.textContent).toBe('Respaldo descargado');
  });

  it('restaura un respaldo mediante confirmación y notifica el resultado', async () => {
    const backup = makeBackup('backup-0002', 'before-import', '2026-12-16T11:00:00.000Z');
    const { controller, restoreSpy } = mount([backup]);
    await controller.open();

    buttonsIn(document.getElementById('backupsList') as HTMLElement, 'Restaurar')[0]?.click();
    expect(document.getElementById('modal-backups')?.classList.contains('hidden')).toBe(true);
    const confirmModal = document.getElementById('modal-confirm') as HTMLElement;
    expect(confirmModal.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('confirmTitle')?.textContent).toBe('Restaurar respaldo');
    expect(document.getElementById('confirmMessage')?.textContent).toContain(
      '2026-12-16T11:00:00.000Z',
    );

    (document.getElementById('btnConfirmOk') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(restoreSpy).toHaveBeenCalledWith('backup-0002');
    expect(document.getElementById('toastMsg')?.textContent).toBe('Respaldo restaurado');
  });

  it('informa cuando la restauración falla o no hay mensaje', async () => {
    const backup = makeBackup('backup-0003', 'before-replace', '2026-12-16T12:00:00.000Z');
    const { controller, restoreSpy } = mount([backup]);
    restoreSpy.mockResolvedValue({ ok: false, message: 'Respaldo no encontrado.' });
    await controller.open();
    buttonsIn(document.getElementById('backupsList') as HTMLElement, 'Restaurar')[0]?.click();
    (document.getElementById('btnConfirmOk') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.getElementById('toastMsg')?.textContent).toBe('Respaldo no encontrado.');

    restoreSpy.mockResolvedValue({ ok: true });
    await controller.open();
    buttonsIn(document.getElementById('backupsList') as HTMLElement, 'Restaurar')[0]?.click();
    (document.getElementById('btnConfirmOk') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(restoreSpy).toHaveBeenCalledTimes(2);
  });

  it('cierra con botones, clic fuera y trapping de foco, y tolera DOM incompleto', async () => {
    const { controller, store } = mount([makeBackup('b1', 'manual', '2026-12-16T09:00:00.000Z')]);
    await controller.open();
    const modal = document.getElementById('modal-backups') as HTMLElement;
    expect(modal.classList.contains('hidden')).toBe(false);

    (document.getElementById('btnCloseBackupsX') as HTMLButtonElement).click();
    expect(modal.classList.contains('hidden')).toBe(true);

    await controller.open();
    (document.getElementById('btnCancelBackups') as HTMLButtonElement).click();
    expect(modal.classList.contains('hidden')).toBe(true);

    await controller.open();
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);

    await controller.open();
    const focusable = modal.querySelector<HTMLButtonElement>('button')!;
    focusable.focus();
    const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    modal.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);

    document.documentElement.innerHTML = '<div id="toastMsg"></div>';
    vi.spyOn(store, 'listAutoBackups').mockResolvedValue([]);
    const isolated = new BackupsModalController(store, new ConfirmModalController());
    expect(() => isolated.bindEvents()).not.toThrow();
    await expect(isolated.open()).resolves.toBeUndefined();
  });
});
