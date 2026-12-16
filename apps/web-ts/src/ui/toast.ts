let toastTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Muestra una notificación temporal no bloqueante en la esquina inferior derecha.
 */
export function showToast(msg: string): void {
  const toast = document.getElementById('toastMsg');
  if (!toast) return;
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.textContent = msg;
  toast.classList.remove('translate-y-20', 'opacity-0');
  if (toastTimer !== undefined) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    toast.classList.add('translate-y-20', 'opacity-0');
  }, 3000);
}
