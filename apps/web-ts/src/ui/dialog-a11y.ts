/**
 * Utilidades de accesibilidad para los diálogos modales.
 *
 * Gestionan `role="dialog"`, `aria-modal`, el foco inicial, el ciclo de tabulación
 * y la restauración del foco al elemento que abrió el modal.
 */

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const previousFocus = new WeakMap<HTMLElement, HTMLElement | null>();

function focusableElements(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.closest('.hidden') && el.getAttribute('aria-hidden') !== 'true',
  );
}

export interface DialogOptions {
  readonly labelledBy?: string;
  readonly initialFocus?: HTMLElement | null;
}

/** Prepara y muestra un modal, moviendo el foco dentro del diálogo. */
export function openDialog(dialog: HTMLElement | null, options: DialogOptions = {}): void {
  if (!dialog) return;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  if (options.labelledBy) dialog.setAttribute('aria-labelledby', options.labelledBy);

  const active = document.activeElement;
  previousFocus.set(dialog, active instanceof HTMLElement ? active : null);

  dialog.classList.remove('hidden');
  dialog.classList.add('flex');

  const target = options.initialFocus ?? focusableElements(dialog)[0] ?? dialog;
  if (target === dialog && !dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');
  target.focus();
}

/** Oculta el modal y devuelve el foco al elemento que lo abrió. */
export function closeDialog(dialog: HTMLElement | null): void {
  if (!dialog) return;
  dialog.classList.add('hidden');
  dialog.classList.remove('flex');
  const target = previousFocus.get(dialog);
  previousFocus.delete(dialog);
  if (target?.isConnected) target.focus();
}

/** Mantiene el foco dentro del modal mientras está abierto (tecla Tab). */
export function trapDialogFocus(dialog: HTMLElement | null, event: KeyboardEvent): void {
  if (!dialog || event.key !== 'Tab') return;
  const focusables = focusableElements(dialog);
  if (focusables.length === 0) {
    event.preventDefault();
    dialog.focus();
    return;
  }
  const first = focusables[0]!;
  const last = focusables[focusables.length - 1]!;
  const current = document.activeElement;

  if (!(current instanceof Node) || !dialog.contains(current)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }

  if (event.shiftKey && (current === first || current === dialog)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && current === last) {
    event.preventDefault();
    first.focus();
  }
}
