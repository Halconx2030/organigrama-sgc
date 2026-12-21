import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_STORAGE_KEY,
  ThemeToggleController,
  applyTheme,
  readStoredTheme,
} from '../../src/ui/theme-toggle.ts';

interface MemoryStorage extends Storage {
  data: Map<string, string>;
}

function createMemoryStorage(): MemoryStorage {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, String(value));
    },
  };
}

function mountToggleButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.id = 'btnThemeToggle';
  button.type = 'button';
  button.setAttribute('aria-pressed', 'false');
  document.body.appendChild(button);
  return button;
}

describe('theme-toggle', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    document.body.innerHTML = '';
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lee el tema guardado o usa claro por defecto', () => {
    expect(readStoredTheme()).toBe('light');
    storage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(readStoredTheme()).toBe('dark');
    storage.setItem(THEME_STORAGE_KEY, 'light');
    expect(readStoredTheme()).toBe('light');
    storage.setItem(THEME_STORAGE_KEY, 'desconocido');
    expect(readStoredTheme()).toBe('light');
  });

  it('sigue prefers-color-scheme cuando no hay tema guardado', () => {
    const matchMediaMock = vi.fn(() => ({ matches: true }) as MediaQueryList);
    vi.stubGlobal('matchMedia', matchMediaMock);
    expect(readStoredTheme()).toBe('dark');
    expect(matchMediaMock).toHaveBeenCalledWith('(prefers-color-scheme: dark)');

    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false }) as MediaQueryList));
    expect(readStoredTheme()).toBe('light');

    // Una preferencia guardada siempre prevalece sobre el sistema.
    storage.setItem(THEME_STORAGE_KEY, 'light');
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true }) as MediaQueryList));
    expect(readStoredTheme()).toBe('light');
  });

  it('tolera matchMedia ausente o que lanza errores', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => { throw new Error('unsupported'); }));
    expect(readStoredTheme()).toBe('light');
    vi.stubGlobal('matchMedia', undefined);
    expect(readStoredTheme()).toBe('light');
  });

  it('sigue los cambios del sistema si el usuario no ha elegido tema', () => {
    const listeners: Array<(event: MediaQueryListEvent) => void> = [];
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
          listeners.push(listener);
        },
      })),
    );
    mountToggleButton();
    const controller = new ThemeToggleController();
    controller.initialize();
    controller.bindEvents();
    expect(controller.getTheme()).toBe('light');
    expect(listeners).toHaveLength(1);
    const notify = (matches: boolean): void => {
      for (const listener of listeners) listener({ matches } as MediaQueryListEvent);
    };

    notify(true);
    expect(controller.getTheme()).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Si el usuario ya eligió tema, los cambios del sistema se ignoran.
    controller.toggle();
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    notify(true);
    expect(controller.getTheme()).toBe('light');
  });

  it('tolera un entorno sin matchMedia o con errores al suscribirse', () => {
    vi.stubGlobal('matchMedia', undefined);
    const controller = new ThemeToggleController();
    expect(() => {
      controller.initialize();
      controller.bindEvents();
    }).not.toThrow();

    vi.stubGlobal('matchMedia', () => {
      throw new Error('unsupported');
    });
    expect(() => {
      controller.initialize();
      controller.bindEvents();
    }).not.toThrow();

    // MediaQueryList sin addEventListener: se omite la suscripción sin fallar.
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false }) as unknown as MediaQueryList),
    );
    expect(() => {
      controller.initialize();
      controller.bindEvents();
    }).not.toThrow();
    expect(controller.getTheme()).toBe('light');
  });

  it('tolera errores de almacenamiento al leer', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('storage blocked');
      },
    });
    expect(readStoredTheme()).toBe('light');
  });

  it('aplica el tema al documento y actualiza el botón', () => {
    const button = mountToggleButton();

    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a modo claro');
    expect(button.getAttribute('title')).toBe('Cambiar a modo claro');

    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Cambiar a modo oscuro');
    expect(button.getAttribute('title')).toBe('Cambiar a modo oscuro');
  });

  it('aplica el tema aunque no exista el botón', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('inicializa desde localStorage y alterna con clic persistente', () => {
    storage.setItem(THEME_STORAGE_KEY, 'dark');
    const button = mountToggleButton();
    const controller = new ThemeToggleController();

    controller.initialize();
    expect(controller.getTheme()).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    controller.bindEvents();
    button.click();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(controller.getTheme()).toBe('light');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(button.getAttribute('aria-pressed')).toBe('false');

    button.click();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('soporta ausencia del botón y errores al persistir', () => {
    const controller = new ThemeToggleController();
    controller.initialize();
    controller.bindEvents();
    expect(controller.getTheme()).toBe('light');

    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
    });
    controller.toggle();
    expect(controller.getTheme()).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
