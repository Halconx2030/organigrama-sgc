import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PALETTES,
  PALETTE_STORAGE_KEY,
  PaletteController,
  applyPalette,
  isPaletteId,
  readStoredPalette,
} from '../../src/ui/palette-toggle.ts';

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

function mountPaletteUi(): { trigger: HTMLButtonElement; buttons: HTMLButtonElement[] } {
  const trigger = document.createElement('button');
  trigger.id = 'btnPaletteMenu';
  trigger.setAttribute('aria-expanded', 'false');
  document.body.appendChild(trigger);
  const buttons = PALETTES.map((palette) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.paletteId = palette.id;
    document.body.appendChild(button);
    return button;
  });
  return { trigger, buttons };
}

describe('palette-toggle', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    document.body.innerHTML = '';
    delete document.documentElement.dataset.palette;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('valida identificadores de paleta', () => {
    expect(isPaletteId('lavender')).toBe(true);
    expect(isPaletteId('glacier')).toBe(true);
    expect(isPaletteId('inexistente')).toBe(false);
    expect(isPaletteId(null)).toBe(false);
    expect(isPaletteId(undefined)).toBe(false);
  });

  it('lee la paleta guardada o usa Lavanda por defecto', () => {
    expect(readStoredPalette()).toBe('lavender');
    storage.setItem(PALETTE_STORAGE_KEY, 'glacier');
    expect(readStoredPalette()).toBe('glacier');
    storage.setItem(PALETTE_STORAGE_KEY, 'desconocida');
    expect(readStoredPalette()).toBe('lavender');
  });

  it('tolera errores de almacenamiento al leer', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('storage blocked');
      },
    });
    expect(readStoredPalette()).toBe('lavender');
  });

  it('aplica la paleta al documento, botón disparador e items', () => {
    const { trigger, buttons } = mountPaletteUi();

    applyPalette('peach');
    expect(document.documentElement.dataset.palette).toBe('peach');
    expect(trigger.getAttribute('aria-label')).toBe('Paleta de colores: Melocotón');
    expect(trigger.getAttribute('title')).toBe('Paleta de colores: Melocotón');
    expect(buttons.find((b) => b.dataset.paletteId === 'peach')?.getAttribute('aria-current')).toBe('true');
    expect(buttons.find((b) => b.dataset.paletteId === 'lavender')?.hasAttribute('aria-current')).toBe(false);
  });

  it('aplica la paleta aunque no exista el botón disparador', () => {
    applyPalette('ruby');
    expect(document.documentElement.dataset.palette).toBe('ruby');
  });

  it('inicializa desde localStorage y responde a clics válidos e inválidos', () => {
    storage.setItem(PALETTE_STORAGE_KEY, 'glacier');
    const { trigger, buttons } = mountPaletteUi();
    const controller = new PaletteController();

    controller.initialize();
    expect(controller.getPalette()).toBe('glacier');
    expect(document.documentElement.dataset.palette).toBe('glacier');
    expect(trigger.getAttribute('aria-label')).toBe('Paleta de colores: Azul Glaciar');

    controller.bindEvents();
    const oliveButton = buttons.find((b) => b.dataset.paletteId === 'olive')!;
    oliveButton.click();
    expect(controller.getPalette()).toBe('olive');
    expect(document.documentElement.dataset.palette).toBe('olive');
    expect(storage.getItem(PALETTE_STORAGE_KEY)).toBe('olive');
    expect(oliveButton.getAttribute('aria-current')).toBe('true');
    expect(trigger.getAttribute('aria-label')).toBe('Paleta de colores: Oliva de Lujo');

    const invalidButton = document.createElement('button');
    invalidButton.dataset.paletteId = 'invalida';
    document.body.appendChild(invalidButton);
    const lateController = new PaletteController();
    lateController.initialize();
    lateController.bindEvents();
    invalidButton.click();
    expect(lateController.getPalette()).toBe('olive');
    expect(document.documentElement.dataset.palette).toBe('olive');
  });

  it('tolera ausencia de items y errores al persistir', () => {
    const controller = new PaletteController();
    controller.initialize();
    controller.bindEvents();
    expect(controller.getPalette()).toBe('lavender');

    const button = document.createElement('button');
    button.dataset.paletteId = 'electric';
    document.body.appendChild(button);
    const withItem = new PaletteController();
    withItem.initialize();
    withItem.bindEvents();
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
    });
    button.click();
    expect(withItem.getPalette()).toBe('electric');
    expect(document.documentElement.dataset.palette).toBe('electric');
  });
});
