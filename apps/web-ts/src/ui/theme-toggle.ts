export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'sgc-theme';

function getToggleButton(): HTMLButtonElement | null {
  return document.getElementById('btnThemeToggle') as HTMLButtonElement | null;
}

/**
 * Lee la preferencia de tema guardada localmente; por defecto usa el tema claro.
 */
export function readStoredTheme(): ThemeMode {
  try {
    const stored = globalThis.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // Almacenamiento no disponible (modo privado, restricciones del navegador).
  }
  return 'light';
}

function persistTheme(theme: ThemeMode): void {
  try {
    globalThis.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Almacenamiento no disponible: el tema sigue aplicado en la sesión.
  }
}

/**
 * Aplica el tema al documento y sincroniza estado accesible del botón de cambio.
 */
export function applyTheme(theme: ThemeMode): void {
  document.documentElement.dataset.theme = theme;
  const button = getToggleButton();
  if (!button) return;
  const isDark = theme === 'dark';
  const label = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  button.setAttribute('aria-pressed', String(isDark));
  button.setAttribute('aria-label', label);
  button.setAttribute('title', label);
}

/**
 * Controlador del conmutador de tema claro / oscuro de la aplicación.
 */
export class ThemeToggleController {
  private theme: ThemeMode = 'light';

  public initialize(): void {
    this.theme = readStoredTheme();
    applyTheme(this.theme);
  }

  public bindEvents(): void {
    const button = getToggleButton();
    button?.addEventListener('click', () => this.toggle());
  }

  public getTheme(): ThemeMode {
    return this.theme;
  }

  public toggle(): void {
    this.theme = this.theme === 'dark' ? 'light' : 'dark';
    applyTheme(this.theme);
    persistTheme(this.theme);
  }
}
