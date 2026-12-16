import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultWorkspace, findNodeAndParent } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import { closeDialog, openDialog, trapDialogFocus } from '../../src/ui/dialog-a11y.ts';
import { setupSvgInteractions } from '../../src/ui/index.ts';

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('ui/dialog-a11y', () => {
  it('abre el diálogo con semántica ARIA, foco inicial y restauración al cerrar', () => {
    document.body.innerHTML = `
      <button id="opener">Abrir</button>
      <div id="dialog" class="hidden">
        <h2 id="dialogTitle">Título</h2>
        <button id="first">Primero</button>
        <button id="last">Último</button>
      </div>`;
    const opener = document.getElementById('opener') as HTMLButtonElement;
    const dialog = document.getElementById('dialog') as HTMLElement;
    opener.focus();

    openDialog(dialog, { labelledBy: 'dialogTitle' });
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('dialogTitle');
    expect(dialog.classList.contains('hidden')).toBe(false);
    expect(document.activeElement?.id).toBe('first');

    closeDialog(dialog);
    expect(dialog.classList.contains('hidden')).toBe(true);
    expect(document.activeElement?.id).toBe('opener');
  });

  it('cicla el foco con Tab y Shift+Tab dentro del diálogo', () => {
    document.body.innerHTML = `
      <div id="dialog">
        <button id="first">Primero</button>
        <button id="last">Último</button>
      </div>`;
    const dialog = document.getElementById('dialog') as HTMLElement;
    const last = document.getElementById('last') as HTMLButtonElement;

    last.focus();
    const forward = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    trapDialogFocus(dialog, forward);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('first');

    const backward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true });
    trapDialogFocus(dialog, backward);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('last');
  });

  it('enfoca el contenedor cuando no hay elementos interactivos', () => {
    document.body.innerHTML = '<div id="dialog">Solo texto</div>';
    const dialog = document.getElementById('dialog') as HTMLElement;
    openDialog(dialog);
    expect(document.activeElement).toBe(dialog);

    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    trapDialogFocus(dialog, tab);
    expect(tab.defaultPrevented).toBe(true);
  });
});

describe('ui/drag-drop', () => {
  function setupDragFixture(): {
    store: WorkspaceStore;
    svg: Element;
    source: Element;
    target: Element;
  } {
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    const store = new WorkspaceStore(createDefaultWorkspace());
    document.body.innerHTML = `
      <div id="workspace">
        <div id="dragGhost" class="hidden"></div>
        <svg id="orgSvg">
          <g class="node-group" data-node-id="adm-cert"><rect /></g>
          <g class="node-group" data-node-id="jefe-gestion"><rect /></g>
          <g class="node-group" data-node-id="jefe-remu"><rect /></g>
        </svg>
      </div>`;
    const svg = document.getElementById('orgSvg') as Element;
    const source = svg.querySelector('[data-node-id="adm-cert"]') as Element;
    const target = svg.querySelector('[data-node-id="jefe-gestion"]') as Element;
    setupSvgInteractions(store);
    return { store, svg, source, target };
  }

  it('reparenta un cargo al soltarlo sobre otro cargo válido', () => {
    const { store, source, target } = setupDragFixture();
    document.elementFromPoint = vi.fn(() => target);

    source.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
    expect(target.classList.contains('node-drop-target')).toBe(true);
    window.dispatchEvent(new MouseEvent('pointerup'));

    const tree = store.getSnapshot().activeChart.orgTree;
    const result = findNodeAndParent('adm-cert', tree);
    expect(result?.parent?.id).toBe('jefe-gestion');
  });

  it('ignora destinos inválidos como cargos de staff y selecciona al hacer clic simple', () => {
    const { store, source } = setupDragFixture();
    const staff = document.querySelector('[data-node-id="jefe-remu"]') as Element;
    document.elementFromPoint = vi.fn(() => staff);

    source.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
    window.dispatchEvent(new MouseEvent('pointerup'));
    const afterDrag = findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree);
    expect(afterDrag?.parent?.id).toBe('jefe-procesos');

    source.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');
  });

  it('permite reordenar y seleccionar cargos con teclado', () => {
    const { store, source } = setupDragFixture();
    source.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');

    source.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }),
    );
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');
  });
});
