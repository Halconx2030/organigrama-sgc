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

  it('tolera diálogos nulos, opciones vacías y activeElement no-HTML', () => {
    expect(() => openDialog(null)).not.toThrow();
    expect(() => closeDialog(null)).not.toThrow();
    expect(() => trapDialogFocus(null, new KeyboardEvent('keydown', { key: 'Tab' }))).not.toThrow();

    document.body.innerHTML = '<div id="dialog">Solo texto</div>';
    const dialog = document.getElementById('dialog') as HTMLElement;
    Object.defineProperty(document, 'activeElement', { configurable: true, value: null });
    openDialog(dialog);
    Reflect.deleteProperty(document, 'activeElement');
    expect(dialog.hasAttribute('aria-labelledby')).toBe(false);
    expect(dialog.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(dialog);
    closeDialog(dialog);
  });

  it('respeta un tabindex existente en el contenedor y no lo sobrescribe', () => {
    document.body.innerHTML = '<div id="dialog" tabindex="0">Solo texto</div>';
    const dialog = document.getElementById('dialog') as HTMLElement;
    openDialog(dialog);
    expect(dialog.getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(dialog);
  });

  it('ignora teclas distintas de Tab y no interviene si el foco está en un elemento intermedio', () => {
    document.body.innerHTML = `
      <div id="dialog">
        <button id="first">1</button>
        <button id="mid">2</button>
        <button id="last">3</button>
      </div>`;
    const dialog = document.getElementById('dialog') as HTMLElement;
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    trapDialogFocus(dialog, enter);
    expect(enter.defaultPrevented).toBe(false);

    const mid = document.getElementById('mid') as HTMLButtonElement;
    mid.focus();
    const forward = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    trapDialogFocus(dialog, forward);
    expect(forward.defaultPrevented).toBe(false);
    expect(document.activeElement?.id).toBe('mid');

    const backward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true });
    trapDialogFocus(dialog, backward);
    expect(backward.defaultPrevented).toBe(false);
    expect(document.activeElement?.id).toBe('mid');
  });

  it('reenfoca el primer o último elemento si el foco está fuera del diálogo al tabular', () => {
    document.body.innerHTML = `
      <button id="outside">Fuera</button>
      <div id="dialog">
        <button id="first">1</button>
        <button id="last">3</button>
      </div>`;
    const dialog = document.getElementById('dialog') as HTMLElement;
    const outside = document.getElementById('outside') as HTMLButtonElement;

    outside.focus();
    const forward = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    trapDialogFocus(dialog, forward);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('first');

    outside.focus();
    const backward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true });
    trapDialogFocus(dialog, backward);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('last');

    Object.defineProperty(document, 'activeElement', { configurable: true, value: null });
    const nullFocus = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    trapDialogFocus(dialog, nullFocus);
    Reflect.deleteProperty(document, 'activeElement');
    expect(nullFocus.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('first');
  });

  it('cicla Shift+Tab desde el contenedor y excluye elementos ocultos o aria-hidden', () => {
    document.body.innerHTML = `
      <div id="dialog" tabindex="-1">
        <button id="first">1</button>
        <button id="last">3</button>
        <div class="hidden"><button id="hidden">Oculto</button></div>
        <button id="ariaHidden" aria-hidden="true">Aria</button>
        <button id="disabled" disabled>Deshabilitado</button>
      </div>`;
    const dialog = document.getElementById('dialog') as HTMLElement;
    dialog.focus();
    const backward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true });
    trapDialogFocus(dialog, backward);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('last');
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
          <g class="node-group" data-node-id="root"><rect /></g>
          <g class="node-group" data-node-id="jefe-procesos"><rect /></g>
          <g class="node-group" data-node-id="adm-cert"><rect /></g>
          <g class="node-group" data-node-id="jefe-gestion"><rect /></g>
          <g class="node-group" data-node-id="jefe-remu"><rect /></g>
          <g class="node-group" data-node-id="fantasma"><rect /></g>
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

  it('no falla si falta el SVG o el fantasma de arrastre', () => {
    const store = new WorkspaceStore(createDefaultWorkspace());
    document.body.innerHTML = '<div id="orgSvg"></div>';
    expect(() => setupSvgInteractions(store)).not.toThrow();
    document.body.innerHTML = '<div id="dragGhost"></div>';
    expect(() => setupSvgInteractions(store)).not.toThrow();
  });

  it('ignora botones no primarios, pointerdown fuera de cargos y pointerup sin arrastre', () => {
    const { store, svg, source } = setupDragFixture();
    document.elementFromPoint = vi.fn(() => null);

    source.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 2, clientX: 10, clientY: 10 }),
    );
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');

    svg.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }),
    );
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');
  });

  it('no activa el arrastre con movimiento mínimo ni al intentar mover la raíz', () => {
    const { store, source, svg } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    const root = svg.querySelector('[data-node-id="root"]') as Element;
    document.elementFromPoint = vi.fn(() => null);

    source.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }),
    );
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 15, clientY: 12 }));
    expect(ghost.classList.contains('hidden')).toBe(true);
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');

    root.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }),
    );
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
    expect(ghost.classList.contains('hidden')).toBe(true);
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');
  });

  it('muestra texto por defecto si el nodo arrastrado no existe y no reasigna sin destino', () => {
    const { store, svg } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    const unknown = svg.querySelector('[data-node-id="fantasma"]') as Element;
    document.elementFromPoint = vi.fn(() => unknown);

    unknown.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }),
    );
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
    expect(ghost.textContent).toBe('MOVIENDO CARGO');
    expect(unknown.classList.contains('node-dragging')).toBe(true);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 60 }));
    expect(unknown.classList.contains('node-drop-target')).toBe(false);
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(ghost.classList.contains('hidden')).toBe(true);
    expect(store.getSnapshot().activeChart.orgTree.children).toHaveLength(6);
  });

  it('rechaza soltar sobre el mismo cargo, sobre un descendiente y sobre un destino inexistente', () => {
    const { store, svg, source } = setupDragFixture();
    const ancestor = svg.querySelector('[data-node-id="jefe-procesos"]') as Element;
    const ghost = document.getElementById('dragGhost') as HTMLElement;

    document.elementFromPoint = vi.fn(() => null);
    ancestor.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }),
    );
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
    expect(ghost.textContent).toBe('JEFE DE PROCESOS');
    expect(ghost.classList.contains('hidden')).toBe(false);

    document.elementFromPoint = vi.fn(() => ancestor);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 60 }));
    expect(ancestor.classList.contains('node-drop-target')).toBe(false);

    document.elementFromPoint = vi.fn(() => source);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 70, clientY: 70 }));
    expect(source.classList.contains('node-drop-target')).toBe(false);

    const phantom = svg.querySelector('[data-node-id="fantasma"]') as Element;
    document.elementFromPoint = vi.fn(() => phantom);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 80, clientY: 80 }));
    expect(phantom.classList.contains('node-drop-target')).toBe(false);

    window.dispatchEvent(new MouseEvent('pointercancel'));
    expect(ghost.classList.contains('hidden')).toBe(true);
    expect(ancestor.classList.contains('node-dragging')).toBe(false);
    expect(findNodeAndParent('jefe-procesos', store.getSnapshot().activeChart.orgTree)?.parent?.id).toBe(
      'sub-rrhh',
    );
  });

  it('ignora atajos fuera de cargos y teclas no gestionadas, y selecciona con espacio', () => {
    const { store, svg, source } = setupDragFixture();
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');

    source.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');

    source.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }),
    );
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');

    source.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }),
    );
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');
  });
});
