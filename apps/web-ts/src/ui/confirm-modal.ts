/**
 * Controlador reutilizable para el modal de confirmación de acciones destructivas.
 */
export class ConfirmModalController {
  private pendingAction: (() => void) | null = null;

  public bindEvents(): void {
    document.getElementById('btnConfirmCloseX')?.addEventListener('click', () => this.close());
    document.getElementById('btnConfirmCancel')?.addEventListener('click', () => this.close());
    document.getElementById('btnConfirmOk')?.addEventListener('click', () => {
      const action = this.pendingAction;
      this.close();
      if (action) action();
    });
    const modalEl = document.getElementById('modal-confirm');
    modalEl?.addEventListener('click', (e) => {
      if (e.target === modalEl) this.close();
    });
  }

  public open(title: string, message: string, onConfirm: () => void): void {
    const titleEl = document.getElementById('confirmTitle');
    const msgEl = document.getElementById('confirmMessage');
    const modal = document.getElementById('modal-confirm');
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    this.pendingAction = onConfirm;
    modal?.classList.remove('hidden');
    modal?.classList.add('flex');
  }

  public close(): void {
    const modal = document.getElementById('modal-confirm');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
    this.pendingAction = null;
  }
}
