import type { SaveStatus } from '../state/index.ts';

export function saveStatusText(status: SaveStatus): string {
  if (status === 'saving') return 'Guardando…';
  if (status === 'error') return 'Error al guardar';
  return 'Guardado ✓';
}

export function renderSaveStatus(
  status: SaveStatus,
  element: HTMLElement | null = document.getElementById('saveStatus'),
): void {
  if (!element) return;
  element.textContent = saveStatusText(status);
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');
  element.dataset.saveStatus = status;
}
