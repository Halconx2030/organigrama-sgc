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
  interface DragFixture {
    store: WorkspaceStore;
    svg: Element;
    source: Element;
    target: Element;
    root: Element;
  }

  function rectFor(width = 1000, height = 500): DOMRect {
    return {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
      toJSON: () => ({}),
    };
  }

  function makeRect(x: number, y: number, width: number, height: number): string {
    return `<rect class="node-rect" x="${x}" y="${y}" width="${width}" height="${height}" />`;
  }

  function setupDragFixture(): DragFixture {
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    const store = new WorkspaceStore(createDefaultWorkspace());
    document.body.innerHTML = `
      <div id="workspace">
        <div id="dragGhost" class="hidden"></div>
        <svg id="orgSvg" viewBox="0 0 1000 500">
          <g class="node-group" data-node-id="root">${makeRect(400, 0, 200, 50)}</g>
          <g class="node-group" data-node-id="jefe-procesos">${makeRect(200, 120, 200, 50)}</g>
          <g class="node-group" data-node-id="adm-cert">${makeRect(100, 200, 200, 50)}</g>
          <g class="node-group" data-node-id="jefe-gestion">${makeRect(700, 120, 200, 50)}</g>
          <g class="node-group" data-node-id="jefe-remu">${makeRect(100, 300, 120, 36)}</g>
          <g class="node-group" data-node-id="fantasma">${makeRect(0, 0, 100, 40)}</g>
        </svg>
      </div>`;
    const svg = document.getElementById('orgSvg') as Element;
    Object.defineProperty(svg, 'getBoundingClientRect', { value: () => rectFor(), configurable: true });
    const source = svg.querySelector('[data-node-id="adm-cert"]') as Element;
    const target = svg.querySelector('[data-node-id="jefe-gestion"]') as Element;
    const root = svg.querySelector('[data-node-id="root"]') as Element;
    setupSvgInteractions(store);
    return { store, svg, source, target, root };
  }

  function pointerDown(element: Element, clientX = 10, clientY = 10): void {
    element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX, clientY }),
    );
  }

  it('mueve libremente un cargo con el ratón, actualiza la vista previa y permite deshacer', () => {
    const { store, source, target } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    document.elementFromPoint = vi.fn(() => target);

    pointerDown(source);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 40 }));
    expect(source.getAttribute('transform')).toBe('translate(50 30)');
    expect(source.classList.contains('node-dragging')).toBe(true);
    expect(target.classList.contains('node-drop-target')).toBe(false);
    expect(ghost.classList.contains('hidden')).toBe(false);
    expect(ghost.textContent).toContain('Shift para reasignar');
    expect(store.getSnapshot().activeChart.orgTree.children).toHaveLength(6);

    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 60, clientY: 40 }));
    const moved = findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree);
    expect(moved?.node.position).toEqual({ x: 250, y: 230 });
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');
    expect(source.hasAttribute('transform')).toBe(false);
    expect(source.classList.contains('node-dragging')).toBe(false);
    expect(ghost.classList.contains('hidden')).toBe(true);

    store.undo();
    expect(
      findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree)?.node.position,
    ).toBeUndefined();
  });

  it('escala el delta del puntero según el viewBox y tolera viewBox inválido', () => {
    const { store, svg, source } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    Object.defineProperty(svg, 'getBoundingClientRect', {
      value: () => rectFor(500, 250),
      configurable: true,
    });
    document.elementFromPoint = vi.fn(() => null);

    pointerDown(source);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 25 }));
    expect(source.getAttribute('transform')).toBe('translate(60 30)');
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 40, clientY: 25 }));
    expect(
      findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree)?.node.position,
    ).toEqual({ x: 260, y: 230 });

    svg.setAttribute('viewBox', 'invalido');
    Object.defineProperty(svg, 'getBoundingClientRect', {
      value: () => rectFor(0, 0),
      configurable: true,
    });
    pointerDown(source);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 30, clientY: 20 }));
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 30, clientY: 20 }));
    expect(
      findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree)?.node.position,
    ).toEqual({ x: 220, y: 210 });
    expect(ghost.classList.contains('hidden')).toBe(true);
  });

  it('reparenta un cargo con Shift al soltarlo sobre otro cargo válido y limpia su posición', () => {
    const { store, source, target } = setupDragFixture();
    store.moveNodePosition('adm-cert', 123, 456);
    document.elementFromPoint = vi.fn(() => target);

    pointerDown(source);
    window.dispatchEvent(
      new MouseEvent('pointermove', { clientX: 60, clientY: 40, shiftKey: true }),
    );
    expect(target.classList.contains('node-drop-target')).toBe(true);
    expect(source.hasAttribute('transform')).toBe(false);
    window.dispatchEvent(
      new MouseEvent('pointerup', { clientX: 60, clientY: 40, shiftKey: true }),
    );

    const result = findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree);
    expect(result?.parent?.id).toBe('jefe-gestion');
    expect(result?.node.position).toBeUndefined();
  });

  it('cancela con Shift si no hay destino válido y rechaza staff, ancestros, descendientes y el mismo cargo', () => {
    const { store, svg, source, target } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    const staff = svg.querySelector('[data-node-id="jefe-remu"]') as Element;
    const ancestor = svg.querySelector('[data-node-id="jefe-procesos"]') as Element;

    document.elementFromPoint = vi.fn(() => null);
    pointerDown(source);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 40, shiftKey: true }));
    expect(ghost.classList.contains('hidden')).toBe(false);
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 60, clientY: 40, shiftKey: true }));
    expect(
      findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree)?.node.position,
    ).toBeUndefined();
    expect(
      findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree)?.parent?.id,
    ).toBe('jefe-procesos');

    const invalidTargets = [staff, source, ancestor];
    for (const invalid of invalidTargets) {
      document.elementFromPoint = vi.fn(() => invalid);
      pointerDown(source);
      window.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 60, clientY: 40, shiftKey: true }),
      );
      expect(invalid.classList.contains('node-drop-target')).toBe(false);
      window.dispatchEvent(new MouseEvent('pointercancel'));
    }
    expect(
      findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree)?.parent?.id,
    ).toBe('jefe-procesos');

    document.elementFromPoint = vi.fn(() => source);
    pointerDown(ancestor);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 40, shiftKey: true }));
    expect(source.classList.contains('node-drop-target')).toBe(false);
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 60, clientY: 40, shiftKey: true }));
    expect(
      findNodeAndParent('jefe-procesos', store.getSnapshot().activeChart.orgTree)?.parent?.id,
    ).toBe('sub-rrhh');
    expect(target.classList.contains('node-drop-target')).toBe(false);
  });

  it('permite mover la raíz libremente y no la reasigna con Shift', () => {
    const { store, svg, target, root } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    document.elementFromPoint = vi.fn(() => null);

    pointerDown(root, 20, 20);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 70, clientY: 50 }));
    expect(root.getAttribute('transform')).toBe('translate(50 30)');
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 55, clientY: 40, shiftKey: true }));
    expect(ghost.classList.contains('hidden')).toBe(false);

    document.elementFromPoint = vi.fn(() => target);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 70, clientY: 50, shiftKey: true }));
    expect(target.classList.contains('node-drop-target')).toBe(false);
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 70, clientY: 50, shiftKey: true }));
    expect(
      findNodeAndParent('root', store.getSnapshot().activeChart.orgTree)?.node.position,
    ).toBeUndefined();

    pointerDown(root, 20, 20);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 70, clientY: 50 }));
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 70, clientY: 50 }));
    expect(
      findNodeAndParent('root', store.getSnapshot().activeChart.orgTree)?.node.position,
    ).toEqual({ x: 550, y: 30 });
    expect(svg.querySelector('[data-node-id="root"]')).toBe(root);
  });

  it('selecciona con clic simple y no activa arrastre con movimiento mínimo', () => {
    const { store, source } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    document.elementFromPoint = vi.fn(() => null);

    pointerDown(source);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 15, clientY: 12 }));
    expect(ghost.classList.contains('hidden')).toBe(true);
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 15, clientY: 12 }));
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');

    pointerDown(source);
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');
  });

  it('muestra texto por defecto si el nodo no existe y no mueve ni reasigna con Shift', () => {
    const { store, svg, target } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    const unknown = svg.querySelector('[data-node-id="fantasma"]') as Element;
    document.elementFromPoint = vi.fn(() => target);

    pointerDown(unknown);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 40 }));
    expect(ghost.textContent).toBe('MOVIENDO CARGO · Shift para reasignar');
    expect(unknown.classList.contains('node-dragging')).toBe(true);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 60, shiftKey: true }));
    expect(target.classList.contains('node-drop-target')).toBe(false);
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 60, clientY: 60, shiftKey: true }));
    expect(ghost.classList.contains('hidden')).toBe(true);
    expect(store.getSnapshot().activeChart.orgTree.children).toHaveLength(6);
  });

  it('ignora cargos sin rect válido y permite mover un cargo sin texto en aria-label', () => {
    const { store, svg, source, target } = setupDragFixture();
    const ghost = document.getElementById('dragGhost') as HTMLElement;
    const broken = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    broken.setAttribute('class', 'node-group');
    broken.setAttribute('data-node-id', 'roto');
    svg.appendChild(broken);
    document.elementFromPoint = vi.fn(() => null);

    pointerDown(broken);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 60 }));
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 60, clientY: 60 }));
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');

    source.setAttribute('aria-label', '');
    document.elementFromPoint = vi.fn(() => target);
    pointerDown(source);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 40 }));
    expect(ghost.textContent).toContain('ADMINISTRATIVO CERTIFICACIÓN');
    window.dispatchEvent(new MouseEvent('pointerup', { clientX: 60, clientY: 40 }));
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

    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 50, clientY: 50 }));
    window.dispatchEvent(new MouseEvent('pointerup'));
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');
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
