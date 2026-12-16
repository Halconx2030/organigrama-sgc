import { beforeEach, describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import {
  CompanySwitcherController,
  ConfirmModalController,
  InspectorController,
  MetaModalController,
  ZoomController,
  renderA4Sheet,
  setupSvgInteractions,
  showToast,
} from '../../src/ui/index.ts';

function setupControllers(): {
  store: WorkspaceStore;
  metaModal: MetaModalController;
  switcher: CompanySwitcherController;
  zoom: ZoomController;
} {
  const store = new WorkspaceStore(createDefaultWorkspace());
  const confirmModal = new ConfirmModalController();
  const zoom = new ZoomController();
  const inspector = new InspectorController(store, confirmModal);
  const metaModal = new MetaModalController(store);
  const switcher = new CompanySwitcherController(store, confirmModal);

  confirmModal.bindEvents();
  zoom.bindEvents();
  inspector.bindEvents();
  metaModal.bindEvents();
  switcher.bindEvents();
  setupSvgInteractions(store);

  store.subscribe((state) => {
    renderA4Sheet(
      state.activeChart.orgTree,
      state.activeChart.docMeta,
      state.selectedNodeId,
      state.activeCompany.theme,
    );
    inspector.render(state);
    switcher.render(state);
  });

  return { store, metaModal, switcher, zoom };
}

describe('ui/integration-flows', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = INDEX_HTML;
  });

  it('renderiza hoja A4 y edita cargos desde el inspector', () => {
    setupControllers();

    expect(document.getElementById('docLogo')?.textContent).toBe('Mi Empresa');
    expect(document.getElementById('versionTableBody')?.children.length).toBe(4);
    expect(document.getElementById('orgSvg')?.innerHTML).toContain('GERENTE GENERAL');

    const titleInput = document.getElementById('inputTitle') as HTMLTextAreaElement;
    titleInput.value = 'SUBGERENCIA OPERACIONES';
    titleInput.dispatchEvent(new Event('input'));
    expect(document.getElementById('orgSvg')?.innerHTML).toContain('SUBGERENCIA OPERACIONES');

    document.getElementById('btnAddStaff')?.click();
    document.getElementById('btnDeleteNode')?.click();
    document.getElementById('btnConfirmOk')?.click();
  });

  it('gestiona modal SGC, multi-empresa, zoom y toast', () => {
    const { store, metaModal, switcher, zoom } = setupControllers();

    metaModal.open();
    document.getElementById('btnAddVersionRow')?.click();
    (document.getElementById('metaLogo') as HTMLInputElement).value = 'Corporación SGC';
    document.getElementById('btnSaveMeta')?.click();
    expect(document.getElementById('docLogo')?.textContent).toBe('Corporación SGC');

    switcher.openModal();
    (document.getElementById('newCompanyName') as HTMLInputElement).value = 'Austral S.A.';
    document.getElementById('btnCreateCompany')?.click();
    expect(store.getSnapshot().workspace.companies).toHaveLength(2);
    expect(store.getSnapshot().activeCompany.name).toBe('Austral S.A.');

    zoom.changeZoom(-0.1);
    expect(document.getElementById('zoomLabel')?.textContent).toBe('90%');
    showToast('Prueba OK');
    expect(document.getElementById('toastMsg')?.textContent).toBe('Prueba OK');
  });

  it('crea, renombra y elimina organigramas desde la barra superior', () => {
    const { store } = setupControllers();
    const deleteBtn = document.getElementById('btnDeleteChart') as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(true);

    document.getElementById('btnNewChart')?.click();
    expect(
      document.getElementById('modal-new-chart')?.classList.contains('hidden'),
    ).toBe(false);
    document.getElementById('btnCreateNewChart')?.click();
    expect(store.getSnapshot().activeCompany.charts).toHaveLength(2);
    expect(deleteBtn.disabled).toBe(false);

    document.getElementById('btnRenameChart')?.click();
    (document.getElementById('renameChartInput') as HTMLInputElement).value = 'Organigrama Planta Sur';
    document.getElementById('btnSaveRenameChart')?.click();
    expect(store.getSnapshot().activeChart.name).toBe('Organigrama Planta Sur');

    document.getElementById('btnDeleteChart')?.click();
    document.getElementById('btnConfirmOk')?.click();
    expect(store.getSnapshot().activeCompany.charts).toHaveLength(1);
    expect(deleteBtn.disabled).toBe(true);
  });
});
