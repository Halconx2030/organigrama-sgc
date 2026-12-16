import { describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import { ConfirmModalController, InspectorController } from '../../src/ui/index.ts';

function setup(): {
  store: WorkspaceStore;
  inspector: InspectorController;
  confirmModal: ConfirmModalController;
} {
  document.documentElement.innerHTML = INDEX_HTML;
  const store = new WorkspaceStore(createDefaultWorkspace());
  const confirmModal = new ConfirmModalController();
  const inspector = new InspectorController(store, confirmModal);
  confirmModal.bindEvents();
  inspector.bindEvents();
  store.subscribe((state) => inspector.render(state));
  return { store, inspector, confirmModal };
}

describe('ui/inspector', () => {
  it('edita el título agrupando cambios por ráfaga de edición y usa SIN NOMBRE si queda vacío', () => {
    const { store } = setup();
    store.selectNode('asist-com');
    const titleInput = document.getElementById('inputTitle') as HTMLTextAreaElement;
    expect(titleInput.value).toBe('ASISTENTE COMERCIAL');

    titleInput.value = 'PRIMERO';
    titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(store.getSnapshot().activeChart.orgTree.title).toBe('GERENTE GENERAL');
    titleInput.value = 'SEGUNDO';
    titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    titleInput.dispatchEvent(new Event('blur'));
    titleInput.value = 'TERCERO';
    titleInput.dispatchEvent(new Event('input', { bubbles: true }));

    const selected = store.getSnapshot().activeChart.orgTree.children
      .flatMap((child) => child.children)
      .find((node) => node.id === 'asist-com');
    expect(selected?.title).toBe('TERCERO');
    expect(store.undo().ok).toBe(true);
    const afterUndo = store.getSnapshot().activeChart.orgTree.children
      .flatMap((child) => child.children)
      .find((node) => node.id === 'asist-com');
    expect(afterUndo?.title).toBe('SEGUNDO');

    titleInput.value = '';
    titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(
      store.getSnapshot().activeChart.orgTree.children
        .flatMap((child) => child.children)
        .find((node) => node.id === 'asist-com')?.title,
    ).toBe('SIN NOMBRE');
  });

  it('cambia estilo y relación del cargo seleccionado, revirtiendo relaciones inválidas', () => {
    const { store } = setup();
    store.selectNode('adm-cert');
    const styleSelect = document.getElementById('inputStyle') as HTMLSelectElement;
    styleSelect.value = 'soft';
    styleSelect.dispatchEvent(new Event('change', { bubbles: true }));
    const findAdmCert = () =>
      store.getSnapshot().activeChart.orgTree.children[0]!.children[0]!.children.find(
        (node) => node.id === 'adm-cert',
      );
    expect(findAdmCert()?.style).toBe('soft');

    const relationSelect = document.getElementById('inputRelation') as HTMLSelectElement;
    relationSelect.value = 'staff';
    relationSelect.dispatchEvent(new Event('change', { bubbles: true }));
    expect(findAdmCert()?.type).toBe('staff');
    relationSelect.value = 'line';
    relationSelect.dispatchEvent(new Event('change', { bubbles: true }));
    expect(findAdmCert()?.type).toBe('line');

    store.selectNode('root');
    relationSelect.value = 'staff';
    relationSelect.dispatchEvent(new Event('change', { bubbles: true }));
    expect(relationSelect.value).toBe('line');
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'El nodo raíz debe permanecer como línea principal.',
    );
  });

  it('reordena cargos con los botones anteriores y siguientes', () => {
    const { store } = setup();
    store.selectNode('adm-cert');
    const prev = document.getElementById('btnMovePrev') as HTMLButtonElement;
    const next = document.getElementById('btnMoveNext') as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    // Si el botón quedara habilitado por un render obsoleto, el store rechaza el movimiento
    prev.disabled = false;
    prev.click();
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'El cargo ya se encuentra en el extremo de su grupo.',
    );

    next.click();
    expect(document.getElementById('toastMsg')?.textContent).toBe('Orden actualizado');
    const jefeProcesos = store
      .getSnapshot()
      .activeChart.orgTree.children[0]!.children[0]!;
    expect(jefeProcesos.children.filter((c) => c.type === 'line')[0]?.id).toBe('analista-remu');

    prev.click();
    expect(
      store
        .getSnapshot()
        .activeChart.orgTree.children[0]!.children[0]!.children.filter((c) => c.type === 'line')[0]
        ?.id,
    ).toBe('adm-cert');
  });

  it('reasigna el cargo mediante el selector de superior y avisa si falla', () => {
    const { store } = setup();
    store.selectNode('adm-cert');
    const parentSelect = document.getElementById('inputParent') as HTMLSelectElement;
    expect(Array.from(parentSelect.options).some((option) => option.value === 'jefe-gestion')).toBe(
      true,
    );
    expect(parentSelect.value).toBe('jefe-procesos');

    parentSelect.value = 'jefe-gestion';
    parentSelect.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.getElementById('toastMsg')?.textContent).toContain('reasignado');
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');

    parentSelect.value = 'jefe-gestion';
    parentSelect.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'El cargo ya depende de ese superior.',
    );
  });

  it('agrega dependencias de línea y bloquea agregar bajo un cargo staff', () => {
    const { store } = setup();
    store.selectNode('root');
    const beforeChildren = store.getSnapshot().activeChart.orgTree.children.length;
    document.getElementById('btnAddLine')?.click();
    expect(store.getSnapshot().activeChart.orgTree.children).toHaveLength(beforeChildren + 1);
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'Nueva área agregada y reorganizada',
    );

    store.selectNode('jefe-remu');
    document.getElementById('btnAddStaff')?.click();
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'Selecciona un cargo de línea principal para agregar dependencias.',
    );
  });

  it('bloquea eliminar la raíz y pide confirmación con nota de rama para cargos con hijos', () => {
    const { store } = setup();
    store.selectNode('root');
    document.getElementById('btnDeleteNode')?.click();
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'No se puede eliminar la Gerencia General.',
    );

    store.selectNode('jefe-procesos');
    document.getElementById('btnDeleteNode')?.click();
    expect(document.getElementById('modal-confirm')?.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('confirmMessage')?.textContent).toContain(
      'y toda su rama dependiente',
    );
    document.getElementById('btnConfirmCancel')?.click();
    expect(
      store.getSnapshot().activeChart.orgTree.children[0]!.children[0]!.id,
    ).toBe('jefe-procesos');
  });

  it('elimina un cargo hoja sin nota de rama al confirmar', () => {
    const { store } = setup();
    store.selectNode('adm-rrhh');
    document.getElementById('btnDeleteNode')?.click();
    const message = document.getElementById('confirmMessage')?.textContent ?? '';
    expect(message).not.toContain('rama dependiente');
    document.getElementById('btnConfirmOk')?.click();
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'Cargo eliminado y organigrama reajustado',
    );
    expect(document.getElementById('modal-confirm')?.classList.contains('hidden')).toBe(true);
  });

  it('actualiza insignia y controles visibles según raíz, cargo staff o cargo de línea', () => {
    const { store } = setup();
    const badge = document.getElementById('nodeBadge');
    const typeWrapper = document.getElementById('typeControlWrapper') as HTMLElement;
    const deleteWrapper = document.getElementById('deleteWrapper') as HTMLElement;
    const reorderWrapper = document.getElementById('reorderWrapper') as HTMLElement;
    const addWrapper = document.getElementById('addDependencyWrapper') as HTMLElement;
    const staffHint = document.getElementById('staffNoChildrenHint') as HTMLElement;

    store.selectNode('root');
    expect(badge?.textContent).toBe('Nivel Máximo');
    expect(typeWrapper.style.display).toBe('none');
    expect(deleteWrapper.style.display).toBe('none');
    expect(reorderWrapper.style.display).toBe('none');
    expect(addWrapper.style.display).toBe('block');
    expect(staffHint.style.display).toBe('none');

    store.selectNode('jefe-remu');
    expect(badge?.textContent).toBe('Staff Lateral');
    expect(addWrapper.style.display).toBe('none');
    expect(staffHint.style.display).toBe('block');
    expect((document.getElementById('btnMovePrev') as HTMLButtonElement).textContent).toBe(
      '↑ Subir',
    );
    expect((document.getElementById('btnMoveNext') as HTMLButtonElement).textContent).toBe(
      '↓ Bajar',
    );

    store.selectNode('asist-com');
    expect(badge?.textContent).toBe('Área / Cargo');
    expect(typeWrapper.style.display).toBe('block');
    expect(deleteWrapper.style.display).toBe('block');
    expect(reorderWrapper.style.display).toBe('block');
    expect(addWrapper.style.display).toBe('block');
    expect(staffHint.style.display).toBe('none');
    expect((document.getElementById('btnMovePrev') as HTMLButtonElement).textContent).toBe(
      '← Izquierda',
    );
    expect((document.getElementById('btnMoveNext') as HTMLButtonElement).textContent).toBe(
      'Derecha →',
    );
  });

  it('edita titular, dotación y vacantes con validación en vivo y errores accesibles', () => {
    const { store } = setup();
    store.selectNode('asist-com');
    const holder = document.getElementById('inputHolder') as HTMLInputElement;
    const positions = document.getElementById('inputPositions') as HTMLInputElement;
    const vacancies = document.getElementById('inputVacancies') as HTMLInputElement;
    const error = document.getElementById('staffingError') as HTMLElement;
    expect(error.classList.contains('hidden')).toBe(true);

    const fire = (el: HTMLElement, type: string): void => {
      el.dispatchEvent(new Event(type, { bubbles: true }));
    };
    const selected = () =>
      store.getSnapshot().activeChart.orgTree.children
        .flatMap((child) => child.children)
        .find((node) => node.id === 'asist-com');

    holder.value = 'x'.repeat(121);
    fire(holder, 'input');
    expect(error.textContent).toBe('El titular no puede superar 120 caracteres.');
    expect(error.classList.contains('hidden')).toBe(false);
    expect(holder.getAttribute('aria-invalid')).toBe('true');

    holder.value = '  Ana Pérez  ';
    fire(holder, 'input');
    expect(error.classList.contains('hidden')).toBe(true);
    expect(holder.hasAttribute('aria-invalid')).toBe(false);

    positions.value = '1.5';
    fire(positions, 'input');
    expect(error.textContent).toBe('La dotación debe ser un entero mayor o igual a 0.');
    expect(positions.getAttribute('aria-invalid')).toBe('true');

    positions.value = '2';
    vacancies.value = '-1';
    fire(vacancies, 'input');
    expect(error.textContent).toBe('Las vacantes deben ser un entero mayor o igual a 0.');
    expect(vacancies.getAttribute('aria-invalid')).toBe('true');

    positions.value = '';
    vacancies.value = '2';
    fire(vacancies, 'input');
    expect(error.textContent).toBe('Las vacantes requieren una dotación definida.');

    positions.value = '2';
    vacancies.value = '5';
    fire(vacancies, 'input');
    expect(error.textContent).toBe('Las vacantes no pueden superar la dotación.');
    // Con error en vivo, change no debe persistir cambios.
    fire(vacancies, 'change');
    expect(selected()?.positions).toBeUndefined();

    positions.value = '3';
    vacancies.value = '1';
    fire(vacancies, 'change');
    expect(selected()?.holder).toBe('Ana Pérez');
    expect(selected()?.positions).toBe(3);
    expect(selected()?.vacancies).toBe(1);

    // render sincroniza los inputs y limpia el error visible.
    positions.value = '2';
    vacancies.value = '9';
    fire(vacancies, 'input');
    expect(error.classList.contains('hidden')).toBe(false);
    store.updateSelectedNode({ holder: 'Luis Soto', positions: 2, vacancies: 0 });
    expect(holder.value).toBe('Luis Soto');
    expect(positions.value).toBe('2');
    expect(vacancies.value).toBe('0');
    expect(error.classList.contains('hidden')).toBe(true);
    expect(vacancies.hasAttribute('aria-invalid')).toBe(false);

    // Limpiar los campos envía null y elimina las propiedades del nodo.
    holder.value = '';
    positions.value = '';
    vacancies.value = '';
    fire(holder, 'change');
    const cleared = selected();
    expect(cleared?.holder).toBeUndefined();
    expect(cleared?.positions).toBeUndefined();
    expect(cleared?.vacancies).toBeUndefined();
    expect(cleared !== undefined && 'holder' in cleared).toBe(false);
  });

  it('no sobrescribe el título mientras está enfocado y tolera nodos o controles ausentes', () => {
    const { store, inspector } = setup();
    store.selectNode('asist-com');
    const titleInput = document.getElementById('inputTitle') as HTMLTextAreaElement;
    titleInput.focus();
    store.updateSelectedNode({ title: 'EDITADO' });
    expect(titleInput.value).toBe('ASISTENTE COMERCIAL');
    titleInput.blur();
    inspector.render(store.getSnapshot());
    expect(titleInput.value).toBe('EDITADO');

    expect(() =>
      inspector.render({ ...store.getSnapshot(), selectedNodeId: 'inexistente' }),
    ).not.toThrow();

    for (const id of [
      'inputTitle',
      'inputStyle',
      'inputRelation',
      'inputHolder',
      'inputPositions',
      'inputVacancies',
      'staffingError',
      'inputParent',
      'nodeBadge',
      'btnMovePrev',
      'btnMoveNext',
      'typeControlWrapper',
      'deleteWrapper',
      'reorderWrapper',
      'addDependencyWrapper',
      'staffNoChildrenHint',
    ]) {
      document.getElementById(id)?.remove();
    }
    expect(() => inspector.render(store.getSnapshot())).not.toThrow();
  });
});
