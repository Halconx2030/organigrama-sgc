export const PALETTE_STORAGE_KEY = 'sgc-palette';

export const PALETTES = [
  { id: 'lavender', name: 'Lavanda' },
  { id: 'glacier', name: 'Azul Glaciar' },
  { id: 'cherry', name: 'Cereza' },
  { id: 'pistachio', name: 'Pistacho' },
  { id: 'aqua', name: 'Aqua Tropical' },
  { id: 'ruby', name: 'Rubí' },
  { id: 'sand', name: 'Arena del Desierto' },
  { id: 'electric', name: 'Cian Eléctrico' },
  { id: 'olive', name: 'Oliva de Lujo' },
  { id: 'peach', name: 'Melocotón' },
] as const;

export type PaletteId = (typeof PALETTES)[number]['id'];

const PALETTE_IDS = new Set<string>(PALETTES.map((palette) => palette.id));

export function isPaletteId(value: string | null | undefined): value is PaletteId {
  return value !== null && value !== undefined && PALETTE_IDS.has(value);
}

/**
 * Lee la paleta guardada localmente; por defecto usa Lavanda.
 */
export function readStoredPalette(): PaletteId {
  try {
    const stored = globalThis.localStorage.getItem(PALETTE_STORAGE_KEY);
    if (isPaletteId(stored)) return stored;
  } catch {
    // Almacenamiento no disponible (modo privado, restricciones del navegador).
  }
  return 'lavender';
}

function persistPalette(palette: PaletteId): void {
  try {
    globalThis.localStorage.setItem(PALETTE_STORAGE_KEY, palette);
  } catch {
    // Almacenamiento no disponible: la paleta sigue aplicada en la sesión.
  }
}

/**
 * Aplica la paleta al documento y sincroniza el estado accesible de los controles.
 */
export function applyPalette(palette: PaletteId): void {
  document.documentElement.dataset.palette = palette;
  const meta = PALETTES.find((item) => item.id === palette);
  const trigger = document.getElementById('btnPaletteMenu');
  if (trigger && meta) {
    const label = `Paleta de colores: ${meta.name}`;
    trigger.setAttribute('aria-label', label);
    trigger.setAttribute('title', label);
  }
  document.querySelectorAll<HTMLElement>('[data-palette-id]').forEach((item) => {
    if (item.dataset.paletteId === palette) {
      item.setAttribute('aria-current', 'true');
    } else {
      item.removeAttribute('aria-current');
    }
  });
}

/**
 * Controlador del selector de paleta de color de la aplicación.
 */
export class PaletteController {
  private palette: PaletteId = 'lavender';

  public initialize(): void {
    this.palette = readStoredPalette();
    applyPalette(this.palette);
  }

  public bindEvents(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-palette-id]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.paletteId;
        if (!isPaletteId(id)) return;
        this.palette = id;
        applyPalette(id);
        persistPalette(id);
      });
    });
  }

  public getPalette(): PaletteId {
    return this.palette;
  }
}
