import { beforeEach, describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { ShortcutsModalController } from '../../src/ui/index.ts';

function setup(): { modal: HTMLElement; controller: ShortcutsModalController } {
  document.documentElement.innerHTML = INDEX_HTML;
  const controller = new ShortcutsModalController();
  controller.bindEvents();
  return { modal: document.getElementById('modal-shortcuts') as HTMLElement, controller };
}

describe('ui/shortcuts-modal', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = '';
  });

  it('abre con foco seguro, semántica de diálogo y cierra con sus botones', () => {
    const { modal, controller } = setup();
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnOpenShortcuts')?.click();
    expect(controller.isOpen()).toBe(true);
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(modal.getAttribute('aria-modal')).toBe('true');
    expect(modal.getAttribute('aria-labelledby')).toBe('shortcutsTitle');
    expect(document.activeElement?.id).toBe('btnCloseShortcuts');

    document.getElementById('btnCloseShortcuts')?.click();
    expect(controller.isOpen()).toBe(false);
    expect(modal.classList.contains('hidden')).toBe(true);

    controller.open();
    document.getElementById('btnCloseShortcutsX')?.click();
    expect(controller.isOpen()).toBe(false);

    controller.open();
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(controller.isOpen()).toBe(false);

    controller.open();
    (modal.querySelector('.modal-card') as HTMLElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    expect(controller.isOpen()).toBe(true);
  });

  it('alterna con toggle y no se abre sobre otro modal ya visible', () => {
    const { modal, controller } = setup();
    controller.toggle();
    expect(controller.isOpen()).toBe(true);
    controller.toggle();
    expect(controller.isOpen()).toBe(false);

    const confirm = document.getElementById('modal-confirm') as HTMLElement;
    confirm.classList.remove('hidden');
    controller.open();
    expect(controller.isOpen()).toBe(false);
    expect(modal.classList.contains('hidden')).toBe(true);

    confirm.classList.add('hidden');
    controller.open();
    expect(controller.isOpen()).toBe(true);
    // Volver a abrir un modal ya abierto no altera el foco.
    controller.open();
    expect(controller.isOpen()).toBe(true);
  });

  it('mantiene el foco atrapado con Tab dentro del modal', () => {
    const { modal, controller } = setup();
    controller.open();
    const closeX = document.getElementById('btnCloseShortcutsX') as HTMLButtonElement;
    const closeFooter = document.getElementById('btnCloseShortcuts') as HTMLButtonElement;
    modal.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(closeX);
    expect(closeFooter).toBeTruthy();
  });

  it('tolera la ausencia del modal y de sus controles', () => {
    document.body.innerHTML = '';
    const controller = new ShortcutsModalController();
    expect(() => {
      controller.bindEvents();
      controller.open();
      controller.close();
      controller.toggle();
    }).not.toThrow();
    expect(controller.isOpen()).toBe(false);
  });

  it('funciona sin botón de cierre y enfoca el primer control disponible', () => {
    document.body.innerHTML = `
      <div id="modal-shortcuts" class="hidden">
        <button id="btnCloseShortcutsX">X</button>
      </div>`;
    const controller = new ShortcutsModalController();
    controller.bindEvents();
    controller.open();
    expect(controller.isOpen()).toBe(true);
    expect(document.activeElement?.id).toBe('btnCloseShortcutsX');
    controller.close();
    expect(controller.isOpen()).toBe(false);
    // Cerrar un modal ya cerrado no falla.
    expect(() => controller.close()).not.toThrow();
  });
});
