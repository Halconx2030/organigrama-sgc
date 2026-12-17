export const INSPECTOR_COLLAPSE_STORAGE_KEY = 'sgc-inspector-collapsed';

const RAIL_ACTIONS = ['expand', 'search', 'edit', 'meta', 'export'] as const;
type RailAction = (typeof RAIL_ACTIONS)[number];

function isRailAction(value: string | undefined): value is RailAction {
  return value !== undefined && (RAIL_ACTIONS as readonly string[]).includes(value);
}

/**
 * Lee si el panel lateral quedó colapsado en la sesión anterior.
 */
export function readStoredCollapsed(): boolean {
  try {
    return globalThis.localStorage.getItem(INSPECTOR_COLLAPSE_STORAGE_KEY) === 'true';
  } catch {
    // Almacenamiento no disponible (modo privado, restricciones del navegador).
    return false;
  }
}

function persistCollapsed(collapsed: boolean): void {
  try {
    globalThis.localStorage.setItem(INSPECTOR_COLLAPSE_STORAGE_KEY, String(collapsed));
  } catch {
    // Almacenamiento no disponible: el estado sigue aplicado en la sesión.
  }
}

/**
 * Alterna la apariencia del panel lateral (panel completo ↔ riel de iconos glass)
 * y sincroniza el estado accesible del botón que lo controla.
 */
export function applyInspectorCollapsed(collapsed: boolean): void {
  const panel = document.getElementById('inspectorPanel');
  panel?.classList.toggle('is-collapsed', collapsed);

  const toggle = document.getElementById('btnToggleInspector');
  if (!toggle) return;
  const label = collapsed ? 'Mostrar panel lateral' : 'Ocultar panel lateral';
  toggle.classList.toggle('is-collapsed', collapsed);
  toggle.setAttribute('aria-expanded', String(!collapsed));
  toggle.setAttribute('aria-label', label);
  toggle.setAttribute('title', label);
}

function focusElement(id: string): void {
  document.getElementById(id)?.focus();
}

/**
 * Controlador del panel lateral colapsable con riel de accesos rápidos.
 */
export class InspectorSidebarController {
  private collapsed = false;

  public initialize(): void {
    this.collapsed = readStoredCollapsed();
    applyInspectorCollapsed(this.collapsed);
  }

  public bindEvents(): void {
    const toggle = document.getElementById('btnToggleInspector');
    toggle?.addEventListener('click', () => {
      this.setCollapsed(!this.collapsed);
    });

    document.querySelectorAll<HTMLElement>('[data-rail-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.railAction;
        if (!isRailAction(action)) return;
        this.runRailAction(action);
      });
    });
  }

  public isCollapsed(): boolean {
    return this.collapsed;
  }

  public setCollapsed(collapsed: boolean): void {
    this.collapsed = collapsed;
    applyInspectorCollapsed(collapsed);
    persistCollapsed(collapsed);
  }

  private runRailAction(action: RailAction): void {
    switch (action) {
      case 'expand':
        this.setCollapsed(false);
        focusElement('btnToggleInspector');
        break;
      case 'search':
        this.setCollapsed(false);
        focusElement('searchInput');
        break;
      case 'edit':
        this.setCollapsed(false);
        focusElement('inputTitle');
        break;
      case 'meta':
        document.getElementById('btnOpenMeta')?.click();
        break;
      case 'export':
        document.getElementById('btnExportPdf')?.click();
        break;
    }
  }
}
