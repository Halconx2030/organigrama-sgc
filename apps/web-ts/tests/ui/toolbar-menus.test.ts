import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { setupToolbarMenus } from '../../src/ui/index.ts';

function keydown(target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('ui/toolbar-menus', () => {
  let cleanup: (() => void) | null = null;

  beforeEach(() => {
    document.documentElement.innerHTML = INDEX_HTML;
    cleanup = setupToolbarMenus(document);
  });

  afterEach(() => {
    cleanup?.();
    cleanup = null;
  });

  function el<T extends HTMLElement = HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  it('inicializa los menús cerrados con aria-expanded=false', () => {
    for (const [triggerId, panelId] of [
      ['menuArchivoBtn', 'menuArchivoPanel'],
      ['menuExportarBtn', 'menuExportarPanel'],
      ['menuVerBtn', 'menuVerPanel'],
    ] as const) {
      expect(el(triggerId).getAttribute('aria-expanded')).toBe('false');
      expect(el(triggerId).getAttribute('aria-haspopup')).toBe('true');
      expect(el(triggerId).getAttribute('aria-controls')).toBe(panelId);
      expect(el(panelId).getAttribute('role')).toBe('menu');
      expect(el(panelId).classList.contains('hidden')).toBe(true);
      expect(el(panelId).hidden).toBe(true);
    }
    expect(document.querySelectorAll('.toolbar-menu-panel [role="menuitem"]').length).toBeGreaterThan(0);
  });

  it('abre y cierra con clic, cierra los demás y enfoca el primer elemento', () => {
    const archivoBtn = el<HTMLButtonElement>('menuArchivoBtn');
    const exportarBtn = el<HTMLButtonElement>('menuExportarBtn');
    const archivoPanel = el('menuArchivoPanel');
    const exportarPanel = el('menuExportarPanel');

    archivoBtn.click();
    expect(archivoBtn.getAttribute('aria-expanded')).toBe('true');
    expect(archivoPanel.hidden).toBe(false);
    expect(archivoPanel.classList.contains('hidden')).toBe(false);
    expect(document.activeElement?.id).toBe('btnImportJson');

    exportarBtn.click();
    expect(archivoBtn.getAttribute('aria-expanded')).toBe('false');
    expect(archivoPanel.hidden).toBe(true);
    expect(exportarBtn.getAttribute('aria-expanded')).toBe('true');
    expect(exportarPanel.hidden).toBe(false);
    expect(document.activeElement?.id).toBe('btnExportSvg');

    exportarBtn.click();
    expect(exportarBtn.getAttribute('aria-expanded')).toBe('false');
    expect(exportarPanel.hidden).toBe(true);
  });

  it('abre con ArrowDown/ArrowUp desde el disparador enfocando primero/último', () => {
    const archivoBtn = el<HTMLButtonElement>('menuArchivoBtn');
    const archivoPanel = el('menuArchivoPanel');
    archivoBtn.focus();

    const down = keydown(archivoBtn, 'ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(archivoPanel.hidden).toBe(false);
    expect(document.activeElement?.id).toBe('btnImportJson');

    keydown(archivoBtn, 'Escape');
    expect(archivoPanel.hidden).toBe(true);
    expect(archivoBtn.getAttribute('aria-expanded')).toBe('false');

    const up = keydown(archivoBtn, 'ArrowUp');
    expect(up.defaultPrevented).toBe(true);
    expect(archivoPanel.hidden).toBe(false);
    expect(document.activeElement?.id).toBe('btnResetDefault');

    // Escape cuando está cerrado no altera nada.
    keydown(archivoBtn, 'Escape');
    keydown(archivoBtn, 'Escape');
    expect(archivoPanel.hidden).toBe(true);
  });

  it('navega con ArrowDown/ArrowUp con ciclo, Home y End ignorando deshabilitados', () => {
    const archivoBtn = el<HTMLButtonElement>('menuArchivoBtn');
    const archivoPanel = el('menuArchivoPanel');
    const resetBtn = el<HTMLButtonElement>('btnResetDefault');
    resetBtn.disabled = true;
    archivoBtn.click();
    expect(document.activeElement?.id).toBe('btnImportJson');

    keydown(archivoPanel, 'ArrowDown');
    expect(document.activeElement?.id).toBe('btnImportExcel');
    keydown(archivoPanel, 'End');
    expect(document.activeElement?.id).toBe('btnExportWorkspace');
    keydown(archivoPanel, 'ArrowDown');
    expect(document.activeElement?.id).toBe('btnImportJson');
    keydown(archivoPanel, 'ArrowUp');
    expect(document.activeElement?.id).toBe('btnExportWorkspace');
    keydown(archivoPanel, 'Home');
    expect(document.activeElement?.id).toBe('btnImportJson');

    // Si el foco no está en un item, ArrowDown va al primero y ArrowUp al último.
    (document.activeElement as HTMLElement).blur();
    keydown(archivoPanel, 'ArrowDown');
    expect(document.activeElement?.id).toBe('btnImportJson');
    (document.activeElement as HTMLElement).blur();
    keydown(archivoPanel, 'ArrowUp');
    expect(document.activeElement?.id).toBe('btnExportWorkspace');

    // Un item aria-disabled también se omite.
    const exportBtn = el<HTMLButtonElement>('btnExportJson');
    exportBtn.setAttribute('aria-disabled', 'true');
    exportBtn.focus();
    keydown(archivoPanel, 'ArrowUp');
    expect(document.activeElement?.id).toBe('btnImportExcel');
    exportBtn.removeAttribute('aria-disabled');

    // Teclas no gestionadas no intervienen.
    const ignored = keydown(archivoPanel, 'x');
    expect(ignored.defaultPrevented).toBe(false);
  });

  it('cierra con Escape devolviendo el foco al disparador', () => {
    const archivoBtn = el<HTMLButtonElement>('menuArchivoBtn');
    const archivoPanel = el('menuArchivoPanel');
    archivoBtn.click();
    expect(document.activeElement?.id).toBe('btnImportJson');

    const escape = keydown(archivoPanel, 'Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(archivoPanel.hidden).toBe(true);
    expect(archivoBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(archivoBtn);
  });

  it('cierra con Tab al salir del menú y no actúa si el panel ya está cerrado', () => {
    const archivoBtn = el<HTMLButtonElement>('menuArchivoBtn');
    const archivoPanel = el('menuArchivoPanel');
    archivoBtn.click();

    keydown(archivoPanel, 'Tab');
    expect(archivoPanel.hidden).toBe(true);
    expect(archivoBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(archivoBtn);

    const closedTab = keydown(archivoPanel, 'Tab');
    expect(closedTab.defaultPrevented).toBe(false);
    expect(archivoPanel.hidden).toBe(true);
  });

  it('cierra al hacer clic fuera, al activar un item y mantiene abierto clic en contenido no-item', () => {
    const archivoBtn = el<HTMLButtonElement>('menuArchivoBtn');
    const archivoPanel = el('menuArchivoPanel');
    const importBtn = el<HTMLButtonElement>('btnImportJson');
    const clickSpy = vi.fn();
    importBtn.addEventListener('click', clickSpy);
    archivoBtn.click();
    importBtn.focus();

    importBtn.click();
    expect(clickSpy).toHaveBeenCalledOnce();
    expect(archivoPanel.hidden).toBe(true);
    expect(archivoBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(archivoBtn);

    archivoBtn.click();
    (el<HTMLButtonElement>('btnExportJson')).focus();
    // Clic en contenedor del panel que no es menuitem (por ejemplo, el título/label del grupo).
    archivoPanel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(archivoPanel.hidden).toBe(false);

    document.body.click();
    expect(archivoPanel.hidden).toBe(true);
    expect(archivoBtn.getAttribute('aria-expanded')).toBe('false');

    // Clic en contenido del panel sin foco dentro no devuelve foco al trigger.
    const exportarBtn = el<HTMLButtonElement>('menuExportarBtn');
    const exportarPanel = el('menuExportarPanel');
    exportarBtn.click();
    (document.activeElement as HTMLElement).blur();
    exportarPanel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(exportarPanel.hidden).toBe(false);
    exportarPanel.children[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(exportarPanel.hidden).toBe(true);
    expect(document.activeElement).not.toBe(exportarBtn);

    exportarBtn.click();
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(exportarPanel.hidden).toBe(true);
  });

  it('tolera menús sin items habilitados y clics en el documento', () => {
    const exportarBtn = el<HTMLButtonElement>('menuExportarBtn');
    const exportarPanel = el('menuExportarPanel');
    for (const button of exportarPanel.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')) {
      button.disabled = true;
    }
    exportarBtn.focus();
    exportarBtn.click();
    expect(exportarPanel.hidden).toBe(false);
    expect(document.activeElement).toBe(exportarBtn);

    const arrow = keydown(exportarPanel, 'ArrowDown');
    expect(arrow.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(exportarBtn);

    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(exportarPanel.hidden).toBe(true);
  });

  it('ignora disparadores sin panel asociado y funciona con raíz HTMLElement', () => {
    cleanup?.();
    cleanup = null;
    const orphan = document.createElement('button');
    orphan.setAttribute('aria-haspopup', 'true');
    orphan.setAttribute('aria-controls', 'panel-inexistente');
    const emptyControls = document.createElement('button');
    emptyControls.setAttribute('aria-haspopup', 'true');
    emptyControls.setAttribute('aria-controls', '');
    document.body.append(orphan, emptyControls);

    const header = document.querySelector('header') as HTMLElement;
    cleanup = setupToolbarMenus(header);
    header.querySelector<HTMLButtonElement>('#menuArchivoBtn')?.click();
    expect(el('menuArchivoPanel').hidden).toBe(false);

    cleanup();
    cleanup = null;
    expect(el('menuArchivoPanel').hidden).toBe(true);
    expect(el('menuArchivoBtn').getAttribute('aria-expanded')).toBe('false');
    // Tras la limpieza ya no responde a clics.
    el<HTMLButtonElement>('menuArchivoBtn').click();
    expect(el('menuArchivoPanel').hidden).toBe(true);
  });
});
