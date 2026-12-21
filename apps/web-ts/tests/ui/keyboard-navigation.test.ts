import { beforeEach, describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace, type OrgNode } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import { setupSvgInteractions } from '../../src/ui/index.ts';

function dispatchKey(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
}

describe('ui/navegación por teclado en SVG', () => {
  let store: WorkspaceStore;

  beforeEach(() => {
    document.documentElement.innerHTML = INDEX_HTML;
    store = new WorkspaceStore(createDefaultWorkspace());
    setupSvgInteractions(store);
  });

  it('navega con flechas entre padre, primer hijo de línea y hermanos', () => {
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');

    dispatchKey('ArrowLeft');
    expect(store.getSnapshot().selectedNodeId).toBe('sub-finanzas');
    dispatchKey('ArrowRight');
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');
    dispatchKey('ArrowRight');
    expect(store.getSnapshot().selectedNodeId).toBe('jefa-cuentas');

    dispatchKey('ArrowUp');
    expect(store.getSnapshot().selectedNodeId).toBe('root');
    // La raíz no tiene padre ni hermanos: no cambia la selección.
    dispatchKey('ArrowUp');
    expect(store.getSnapshot().selectedNodeId).toBe('root');
    dispatchKey('ArrowLeft');
    expect(store.getSnapshot().selectedNodeId).toBe('root');

    dispatchKey('ArrowDown');
    expect(store.getSnapshot().selectedNodeId).toBe('sub-rrhh');

    // Salta cargos staff al buscar el primer hijo de línea.
    store.selectNode('jefe-procesos');
    dispatchKey('ArrowDown');
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');

    // Un cargo hoja no tiene destino inferior.
    store.selectNode('analista-remu');
    dispatchKey('ArrowDown');
    expect(store.getSnapshot().selectedNodeId).toBe('analista-remu');
  });

  it('usa el primer hijo aunque sea staff cuando no hay hijos de línea', () => {
    const staffOnlyChild: OrgNode = {
      id: 'root',
      title: 'GERENTE',
      style: 'primary',
      type: 'line',
      children: [
        { id: 'asesor', title: 'ASESOR STAFF', style: 'soft', type: 'staff', children: [] },
      ],
    };
    store.replaceActiveChart(staffOnlyChild);
    dispatchKey('ArrowDown');
    expect(store.getSnapshot().selectedNodeId).toBe('asesor');
  });

  it('enfoca el inspector con Enter y respeta campos editables y botones', () => {
    const enter = dispatchKey('Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('inputTitle');

    // Con un campo editable enfocado, las flechas y Enter no navegan.
    store.selectNode('sub-operaciones');
    dispatchKey('ArrowUp');
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');
    dispatchKey('Enter');
    expect(document.activeElement?.id).toBe('inputTitle');

    // Sobre un botón, Enter conserva su comportamiento nativo.
    const zoomBtn = document.getElementById('btnZoomIn') as HTMLButtonElement;
    zoomBtn.focus();
    const buttonEnter = dispatchKey('Enter');
    expect(buttonEnter.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(zoomBtn);
  });

  it('ignora modificadores y teclas no gestionadas', () => {
    const ctrl = dispatchKey('ArrowUp', { ctrlKey: true });
    expect(ctrl.defaultPrevented).toBe(false);
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');

    dispatchKey('ArrowUp', { metaKey: true });
    dispatchKey('ArrowUp', { altKey: true });
    dispatchKey('a');
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');
  });

  it('ignora la navegación global mientras hay un modal abierto', () => {
    const modal = document.getElementById('modal-shortcuts') as HTMLElement;
    modal.classList.remove('hidden');
    dispatchKey('ArrowDown');
    dispatchKey('c');
    dispatchKey('Enter');
    expect(store.getSnapshot().selectedNodeId).toBe('sub-operaciones');

    modal.classList.add('hidden');
    dispatchKey('ArrowDown');
    expect(store.getSnapshot().selectedNodeId).toBe('jefe-operaciones');
  });

  it('tolera la ausencia del inspector al pulsar Enter', () => {
    document.getElementById('inputTitle')?.remove();
    const enter = dispatchKey('Enter');
    expect(enter.defaultPrevented).toBe(false);
  });
});
