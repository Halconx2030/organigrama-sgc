import { describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import {
  CompanySwitcherController,
  ConfirmModalController,
} from '../../src/ui/index.ts';

function setup(): {
  store: WorkspaceStore;
  switcher: CompanySwitcherController;
  confirmModal: ConfirmModalController;
} {
  document.documentElement.innerHTML = INDEX_HTML;
  const store = new WorkspaceStore(createDefaultWorkspace());
  const confirmModal = new ConfirmModalController();
  const switcher = new CompanySwitcherController(store, confirmModal);
  confirmModal.bindEvents();
  switcher.bindEvents();
  store.subscribe((state) => switcher.render(state));
  return { store, switcher, confirmModal };
}

function findButtonByText(root: ParentNode, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

describe('ui/company-switcher', () => {
  it('cambia empresa activa y organigrama desde los selectores superiores', () => {
    const { store } = setup();
    const companySelect = document.getElementById('selectCompany') as HTMLSelectElement;
    const chartSelect = document.getElementById('selectChart') as HTMLSelectElement;

    store.createCompanyProfile({ name: 'Otra Empresa' });
    const originalCompanyId = store.getSnapshot().workspace.companies[0]!.companyId;
    companySelect.value = originalCompanyId;
    companySelect.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.getSnapshot().activeCompany.name).toBe('Mi Empresa');
    expect(document.getElementById('toastMsg')?.textContent).toBe('Empresa activada');

    store.createChartEntry('Segundo Organigrama');
    const firstChartId = store.getSnapshot().activeCompany.charts[0]!.chartId;
    chartSelect.value = firstChartId;
    chartSelect.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.getSnapshot().activeChart.chartId).toBe(firstChartId);

    const deleteBtn = document.getElementById('btnDeleteChart') as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(false);
  });

  it('abre el modal de nuevo organigrama, crea desde plantilla y cierra con botones/fondo', () => {
    const { store } = setup();
    const modal = document.getElementById('modal-new-chart') as HTMLElement;
    const select = document.getElementById('selectNewChartTemplate') as HTMLSelectElement;
    const nameInput = document.getElementById('newChartName') as HTMLInputElement;

    document.getElementById('btnNewChart')?.click();
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(Array.from(select.options).map((opt) => opt.value)).toEqual([
      '',
      'manufactura',
      'salud',
      'retail',
      'servicios',
    ]);

    select.value = 'manufactura';
    nameInput.value = 'Planta Manufactura';
    nameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(store.getSnapshot().activeCompany.charts).toHaveLength(2);
    expect(store.getSnapshot().activeChart.name).toBe('Planta Manufactura');
    expect(store.getSnapshot().activeChart.orgTree.title).toBe('GERENTE GENERAL');
    expect(store.getSnapshot().activeChart.orgTree.holder).toBe('María José Muñoz');
    expect(store.getSnapshot().activeChart.orgTree.id).not.toBe('man-root');
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('toastMsg')?.textContent).toBe('Organigrama creado');

    document.getElementById('btnNewChart')?.click();
    select.value = '';
    nameInput.value = '  ';
    document.getElementById('btnCreateNewChart')?.click();
    expect(store.getSnapshot().activeChart.name).toBe('Organigrama 3');

    document.getElementById('btnNewChart')?.click();
    document.getElementById('btnCloseNewChartX')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnNewChart')?.click();
    document.getElementById('btnCancelNewChart')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnNewChart')?.click();
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnNewChart')?.click();
    modal.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(modal.getAttribute('role')).toBe('dialog');

    document.getElementById('modal-new-chart')?.remove();
    expect(() => {
      document.getElementById('btnNewChart')?.click();
    }).not.toThrow();
  });

  it('duplica el organigrama activo y una empresa completa con IDs nuevos', () => {
    const { store } = setup();
    const originalTreeId = store.getSnapshot().activeChart.orgTree.id;
    document.getElementById('btnDuplicateChart')?.click();
    expect(store.getSnapshot().activeCompany.charts).toHaveLength(2);
    expect(store.getSnapshot().activeChart.name).toBe('Copia de Organigrama General SGC');
    expect(store.getSnapshot().activeChart.orgTree.id).not.toBe(originalTreeId);
    expect(document.getElementById('toastMsg')?.textContent).toBe('Organigrama duplicado');

    document.getElementById('btnManageCompanies')?.click();
    const container = document.getElementById('companyListContainer') as HTMLElement;
    const card = container.children[0] as HTMLElement;
    findButtonByText(card, 'Duplicar')!.click();
    expect(store.getSnapshot().workspace.companies).toHaveLength(2);
    expect(store.getSnapshot().activeCompany.name).toBe('Copia de Mi Empresa');
    expect(store.getSnapshot().activeChart.orgTree.id).not.toBe(
      store.getSnapshot().workspace.companies[0]!.charts[0]!.orgTree.id,
    );
    expect(document.getElementById('toastMsg')?.textContent).toBe('Empresa duplicada');
  });

  it('tolera el modal de nuevo organigrama y botones de duplicar ausentes', () => {
    const { switcher } = setup();
    for (const id of ['btnDuplicateChart', 'modal-new-chart', 'btnNewChart']) {
      document.getElementById(id)?.remove();
    }
    expect(() => switcher.openNewChartModal()).not.toThrow();
    expect(() => switcher.closeNewChartModal()).not.toThrow();
  });

  it('renombra con Enter, valida nombres vacíos y tolera la ausencia del input', () => {
    const { store } = setup();
    document.getElementById('btnRenameChart')?.click();
    const modal = document.getElementById('modal-rename-chart') as HTMLElement;
    const input = document.getElementById('renameChartInput') as HTMLInputElement;
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(input.value).toBe('Organigrama General SGC');

    input.value = '   ';
    document.getElementById('btnSaveRenameChart')?.click();
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'Ingresa un nombre válido para el organigrama.',
    );
    expect(modal.classList.contains('hidden')).toBe(false);

    input.value = 'Organigrama Planta Norte';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(store.getSnapshot().activeChart.name).toBe('Organigrama Planta Norte');
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('toastMsg')?.textContent).toBe('Organigrama renombrado');

    input.remove();
    document.getElementById('btnRenameChart')?.click();
    document.getElementById('btnSaveRenameChart')?.click();
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'Ingresa un nombre válido para el organigrama.',
    );
  });

  it('cierra el modal de renombrar por botones, fondo y teclado', () => {
    setup();
    const modal = document.getElementById('modal-rename-chart') as HTMLElement;

    document.getElementById('btnRenameChart')?.click();
    document.getElementById('btnCloseRenameChartX')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnRenameChart')?.click();
    document.getElementById('btnCancelRenameChart')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnRenameChart')?.click();
    (document.getElementById('renameChartInput') as HTMLInputElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    expect(modal.classList.contains('hidden')).toBe(false);
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnRenameChart')?.click();
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(modal.getAttribute('role')).toBe('dialog');
  });

  it('elimina el organigrama activo mediante confirmación', () => {
    const { store } = setup();
    store.createChartEntry('Por eliminar');
    document.getElementById('btnDeleteChart')?.click();
    expect(document.getElementById('modal-confirm')?.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('confirmTitle')?.textContent).toBe('Eliminar organigrama');
    expect(document.getElementById('confirmMessage')?.textContent).toContain('Por eliminar');

    document.getElementById('btnConfirmOk')?.click();
    expect(store.getSnapshot().activeCompany.charts).toHaveLength(1);
    expect(document.getElementById('toastMsg')?.textContent).toBe('Organigrama eliminado');
    expect((document.getElementById('btnDeleteChart') as HTMLButtonElement).disabled).toBe(true);
  });

  it('advierte si el organigrama a eliminar ya no existe al confirmar', () => {
    const { store } = setup();
    store.createChartEntry('Se borra antes');
    const doomedId = store.getSnapshot().activeChart.chartId;
    document.getElementById('btnDeleteChart')?.click();
    store.deleteChartEntry(doomedId);
    document.getElementById('btnConfirmOk')?.click();
    expect(document.getElementById('toastMsg')?.textContent).not.toBe('Organigrama eliminado');
  });

  it('crea empresas con datos y colores personalizados y muestra el ID fiscal', () => {
    const { store } = setup();
    document.getElementById('btnManageCompanies')?.click();
    const modal = document.getElementById('modal-company') as HTMLElement;
    expect(modal.classList.contains('hidden')).toBe(false);

    (document.getElementById('newCompanyName') as HTMLInputElement).value = 'Austral S.A.';
    (document.getElementById('newCompanyTaxId') as HTMLInputElement).value = '76.123.456-7';
    (document.getElementById('newThemePrimary') as HTMLInputElement).value = '#112233';
    (document.getElementById('newThemeHighlight') as HTMLInputElement).value = '#223344';
    (document.getElementById('newThemeSoft') as HTMLInputElement).value = '#334455';
    document.getElementById('btnCreateCompany')?.click();

    expect(store.getSnapshot().workspace.companies).toHaveLength(2);
    const company = store.getSnapshot().activeCompany;
    expect(company.name).toBe('Austral S.A.');
    expect(company.taxId).toBe('76.123.456-7');
    expect(company.theme.primaryColor).toBe('#112233');
    expect(company.theme.highlightColor).toBe('#223344');
    expect(company.theme.softColor).toBe('#334455');
    expect((document.getElementById('newCompanyName') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('newCompanyTaxId') as HTMLInputElement).value).toBe('');
    expect(document.getElementById('toastMsg')?.textContent).toBe(
      'Empresa "Austral S.A." creada y activada',
    );

    const container = document.getElementById('companyListContainer') as HTMLElement;
    expect(container.children).toHaveLength(2);
    expect(container.textContent).toContain('Austral S.A. (Activa)');
    expect(container.textContent).toContain('76.123.456-7');

    const firstCard = container.children[0] as HTMLElement;
    const activateBtn = findButtonByText(firstCard, 'Activar');
    expect(activateBtn).toBeDefined();
    activateBtn!.click();
    expect(store.getSnapshot().activeCompany.name).toBe('Mi Empresa');
    expect(container.textContent).toContain('Austral S.A.');
    expect(container.textContent).not.toContain('Austral S.A. (Activa)');
  });

  it('elimina empresas con confirmación y avisa si ya fue eliminada', () => {
    const { store, switcher } = setup();
    switcher.openModal();
    (document.getElementById('newCompanyName') as HTMLInputElement).value = 'Temporal S.A.';
    document.getElementById('btnCreateCompany')?.click();
    const container = document.getElementById('companyListContainer') as HTMLElement;
    const tempCompany = store.getSnapshot().activeCompany;
    expect(container.children).toHaveLength(2);

    const tempCard = container.children[1] as HTMLElement;
    findButtonByText(tempCard, 'Eliminar')!.click();
    expect(document.getElementById('confirmTitle')?.textContent).toBe('Eliminar empresa');
    expect(document.getElementById('confirmMessage')?.textContent).toContain('Temporal S.A.');
    document.getElementById('btnConfirmOk')?.click();
    expect(store.getSnapshot().workspace.companies).toHaveLength(1);
    expect(document.getElementById('toastMsg')?.textContent).toBe('Empresa eliminada');

    switcher.openModal();
    (document.getElementById('newCompanyName') as HTMLInputElement).value = 'Otra Temporal';
    document.getElementById('btnCreateCompany')?.click();
    const duplicateCard = container.children[1] as HTMLElement;
    findButtonByText(duplicateCard, 'Eliminar')!.click();
    const duplicateId = store.getSnapshot().activeCompany.companyId;
    store.deleteCompanyProfile(duplicateId);
    document.getElementById('btnConfirmOk')?.click();
    expect(document.getElementById('toastMsg')?.textContent).not.toBe('Empresa eliminada');
    expect(tempCompany.companyId).not.toBe(duplicateId);
  });

  it('cierra el modal de empresas por botones, fondo y teclado', () => {
    setup();
    const modal = document.getElementById('modal-company') as HTMLElement;

    document.getElementById('btnManageCompanies')?.click();
    document.getElementById('btnCloseCompanyX')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnManageCompanies')?.click();
    document.getElementById('btnCloseCompany')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnManageCompanies')?.click();
    (document.getElementById('newCompanyName') as HTMLInputElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    expect(modal.classList.contains('hidden')).toBe(false);
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);

    document.getElementById('btnManageCompanies')?.click();
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(modal.getAttribute('role')).toBe('dialog');
  });

  it('usa valores por defecto y tolera campos ausentes al crear empresa', () => {
    const { store } = setup();
    (document.getElementById('newCompanyName') as HTMLInputElement).value = '';
    (document.getElementById('newCompanyTaxId') as HTMLInputElement).value = '';
    for (const id of ['newThemePrimary', 'newThemeHighlight', 'newThemeSoft']) {
      document.getElementById(id)?.remove();
    }
    document.getElementById('btnCreateCompany')?.click();
    const first = store.getSnapshot().activeCompany;
    expect(first.name).toBe('Nueva Empresa');
    expect(first.taxId).toBe('');
    expect(first.theme.primaryColor).toBe('#bce3fa');
    expect(first.theme.highlightColor).toBe('#60a5fa');
    expect(first.theme.softColor).toBe('#d9e6fc');

    for (const id of ['newCompanyName', 'newCompanyTaxId']) {
      document.getElementById(id)?.remove();
    }
    document.getElementById('btnCreateCompany')?.click();
    const second = store.getSnapshot().activeCompany;
    expect(second.name).toBe('Nueva Empresa');
    expect(second.taxId).toBe('');
    expect(second.companyId).not.toBe(first.companyId);
  });

  it('no falla al renderizar si falta el contenedor de empresas', () => {
    const { store, switcher } = setup();
    document.getElementById('companyListContainer')?.remove();
    expect(() => switcher.render(store.getSnapshot())).not.toThrow();
  });
});
