import { closeDialog, openDialog, trapDialogFocus } from './dialog-a11y.ts';

/**
 * Controlador del modal de atajos de teclado (se abre con `?` o desde el menú Ver).
 */
export class ShortcutsModalController {
  public open(): void {
    const modal = this.modal();
    if (!modal || this.isOpen()) return;
    if (this.otherModalOpen(modal)) return;
    openDialog(modal, {
      labelledBy: 'shortcutsTitle',
      initialFocus: document.getElementById('btnCloseShortcuts'),
    });
  }

  public close(): void {
    const modal = this.modal();
    if (!modal || modal.classList.contains('hidden')) return;
    closeDialog(modal);
  }

  public toggle(): void {
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
  }

  public isOpen(): boolean {
    const modal = this.modal();
    return Boolean(modal) && !modal?.classList.contains('hidden');
  }

  public bindEvents(): void {
    const modal = this.modal();
    document.getElementById('btnOpenShortcuts')?.addEventListener('click', () => this.open());
    document.getElementById('btnCloseShortcuts')?.addEventListener('click', () => this.close());
    document.getElementById('btnCloseShortcutsX')?.addEventListener('click', () => this.close());
    modal?.addEventListener('click', (event) => {
      if (event.target === modal) this.close();
    });
    modal?.addEventListener('keydown', (event) => trapDialogFocus(modal, event));
  }

  private modal(): HTMLElement | null {
    return document.getElementById('modal-shortcuts');
  }

  private otherModalOpen(own: HTMLElement): boolean {
    return Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop')).some(
      (candidate) => candidate !== own && !candidate.classList.contains('hidden'),
    );
  }
}
