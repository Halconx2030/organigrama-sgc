import './styles/main.css';
import {
  exportChartToPdf,
  exportChartToPng,
  exportChartToSvg,
  getSafeVersionTag,
  triggerBlobDownload,
} from './exporters/index.ts';
import {
  IndexedDbWorkspaceStorage,
  parseImportedPayload,
  serializeChartV1,
  serializeWorkspaceV2,
} from './persistence/index.ts';
import { WorkspaceStore, type ActionFeedback, type StoreSnapshot } from './state/index.ts';
import {
  BackupsModalController,
  CompanySwitcherController,
  ConfirmModalController,
  InspectorController,
  InspectorSidebarController,
  MetaModalController,
  OnboardingController,
  PaletteController,
  RevisionsModalController,
  SearchBoxController,
  ThemeToggleController,
  ZoomController,
  renderA4Sheet,
  renderSaveStatus,
  setupSvgInteractions,
  setupToolbarMenus,
  showToast,
} from './ui/index.ts';

function updateHistoryButtons(state: StoreSnapshot): void {
  const undoBtn = document.getElementById('btnUndo') as HTMLButtonElement | null;
  const redoBtn = document.getElementById('btnRedo') as HTMLButtonElement | null;
  if (undoBtn) undoBtn.disabled = !state.canUndo;
  if (redoBtn) redoBtn.disabled = !state.canRedo;
}

function bindCollapseActions(store: WorkspaceStore): void {
  const bind = (id: string, action: () => ActionFeedback): void => {
    document.getElementById(id)?.addEventListener('click', () => {
      const res = action();
      if (res.message) showToast(res.message);
    });
  };
  bind('btnToggleCollapse', () => store.toggleCollapsed(store.getSnapshot().selectedNodeId));
  bind('btnExpandAll', () => store.expandAll());
  bind('btnCollapseAll', () => store.collapseAll());
  bind('btnResetPositions', () => store.resetManualPositions());
}

function bindTopBarActions(
  store: WorkspaceStore,
  confirmModal: ConfirmModalController,
): void {
  document.getElementById('btnUndo')?.addEventListener('click', () => {
    const res = store.undo();
    if (res.message) showToast(res.message);
  });
  document.getElementById('btnRedo')?.addEventListener('click', () => {
    const res = store.redo();
    if (res.message) showToast(res.message);
  });
  bindCollapseActions(store);

  document.getElementById('btnResetDefault')?.addEventListener('click', () => {
    confirmModal.open(
      'Restaurar estructura base',
      '¿Deseas restaurar el organigrama original y los datos SGC de fábrica? Se conservará la opción de Deshacer (Ctrl+Z).',
      () => {
        store.resetActiveChartToDefault();
        showToast('Organigrama restaurado a la estructura base');
      },
    );
  });

  document.getElementById('btnExportJson')?.addEventListener('click', () => {
    const { activeChart } = store.getSnapshot();
    const payload = serializeChartV1(activeChart.orgTree, activeChart.docMeta);
    triggerBlobDownload(
      new Blob([payload], { type: 'application/json;charset=utf-8' }),
      `organigrama_sgc_v${getSafeVersionTag(activeChart.docMeta.version)}.json`,
    );
    showToast('Respaldo JSON descargado');
  });

  document.getElementById('btnExportWorkspace')?.addEventListener('click', () => {
    const { workspace } = store.getSnapshot();
    const payload = serializeWorkspaceV2(workspace);
    triggerBlobDownload(
      new Blob([payload], { type: 'application/json;charset=utf-8' }),
      'sgc_workspace_multiempresa.sgc-workspace.json',
    );
    showToast('Respaldo multi-empresa v2 descargado');
  });

  const importInput = document.getElementById('importJsonInput') as HTMLInputElement | null;
  document.getElementById('btnImportJson')?.addEventListener('click', () => importInput?.click());
  importInput?.addEventListener('change', (e) => {
    const target = e.target as HTMLInputElement;
    const file = target.files?.[0];
    target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedPayload(typeof reader.result === 'string' ? reader.result : '');
      if (!parsed) {
        showToast('El archivo JSON no contiene un organigrama válido.');
        return;
      }
      if (parsed.kind === 'workspace-v2') {
        store.replaceWorkspace(parsed.workspace);
        showToast('Espacio multi-empresa v2 importado');
      } else {
        store.replaceActiveChart(parsed.orgTree, parsed.docMeta);
        showToast('Organigrama importado correctamente');
      }
    };
    reader.onerror = () => showToast('No se pudo leer el archivo seleccionado.');
    reader.readAsText(file, 'utf-8');
  });

  document.getElementById('btnExportSvg')?.addEventListener('click', () => {
    const { activeChart, activeCompany } = store.getSnapshot();
    exportChartToSvg(activeChart.orgTree, activeChart.docMeta, activeCompany.theme);
    showToast('Archivo SVG exportado');
  });

  document.getElementById('btnExportPng')?.addEventListener('click', () => {
    const { activeChart, activeCompany } = store.getSnapshot();
    void exportChartToPng(activeChart.orgTree, activeChart.docMeta, activeCompany.theme).then(
      (ok) => showToast(ok ? 'Imagen PNG exportada' : 'Error al renderizar el PNG desde el SVG.'),
    );
  });

  document.getElementById('btnExportPdf')?.addEventListener('click', () => {
    const { activeChart, activeCompany } = store.getSnapshot();
    exportChartToPdf(activeChart.orgTree, activeChart.docMeta, activeCompany.theme);
    showToast('PDF A4 horizontal generado');
  });
}

function isEditableElementFocused(): boolean {
  const tag = document.activeElement?.tagName ?? '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function handleUndoRedoShortcut(e: KeyboardEvent, store: WorkspaceStore): void {
  const key = e.key.toLowerCase();
  if (!(e.ctrlKey || e.metaKey)) return;
  if (!e.shiftKey && key === 'z') {
    e.preventDefault();
    const res = store.undo();
    if (res.message) showToast(res.message);
    return;
  }
  if (key === 'y' || (e.shiftKey && key === 'z')) {
    e.preventDefault();
    const res = store.redo();
    if (res.message) showToast(res.message);
  }
}

function bindGlobalShortcuts(
  store: WorkspaceStore,
  confirmModal: ConfirmModalController,
  metaModal: MetaModalController,
  companySwitcher: CompanySwitcherController,
  revisionsModal: RevisionsModalController,
  backupsModal: BackupsModalController,
): void {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      confirmModal.close();
      metaModal.close();
      companySwitcher.closeModal();
      companySwitcher.closeRenameModal();
      revisionsModal.close();
      backupsModal.close();
      return;
    }
    if (isEditableElementFocused()) return;
    handleUndoRedoShortcut(e, store);
  });
}

let pendingState: StoreSnapshot | null = null;
let renderFrame: number | null = null;

async function bootstrap(): Promise<void> {
  const storage = new IndexedDbWorkspaceStorage();
  const store = new WorkspaceStore(undefined, storage);
  store.setSaveErrorHandler((message) => showToast(message));
  const confirmModal = new ConfirmModalController();
  const zoomControls = new ZoomController();
  const inspector = new InspectorController(store, confirmModal);
  const metaModal = new MetaModalController(store);
  const companySwitcher = new CompanySwitcherController(store, confirmModal);
  const searchBox = new SearchBoxController(store);
  const onboarding = new OnboardingController(storage);
  const revisionsModal = new RevisionsModalController(store, storage, confirmModal);
  const backupsModal = new BackupsModalController(store, confirmModal);
  const paletteToggle = new PaletteController();
  const themeToggle = new ThemeToggleController();
  const inspectorSidebar = new InspectorSidebarController();

  paletteToggle.initialize();
  paletteToggle.bindEvents();
  themeToggle.initialize();
  themeToggle.bindEvents();
  inspectorSidebar.initialize();
  inspectorSidebar.bindEvents();
  confirmModal.bindEvents();
  zoomControls.bindEvents();
  inspector.bindEvents();
  metaModal.bindEvents();
  companySwitcher.bindEvents();
  searchBox.bindEvents();
  onboarding.bindEvents();
  revisionsModal.bindEvents();
  backupsModal.bindEvents();
  setupToolbarMenus();
  bindTopBarActions(store, confirmModal);
  bindGlobalShortcuts(
    store,
    confirmModal,
    metaModal,
    companySwitcher,
    revisionsModal,
    backupsModal,
  );
  setupSvgInteractions(store);

  store.subscribe((state) => {
    pendingState = state;
    renderSaveStatus(state.saveStatus);
    if (renderFrame !== null) return;
    renderFrame = requestAnimationFrame(() => {
      renderFrame = null;
      if (!pendingState) return;
      renderA4Sheet(
        pendingState.activeChart.orgTree,
        pendingState.activeChart.docMeta,
        pendingState.selectedNodeId,
        pendingState.activeCompany.theme,
        pendingState.collapsedNodeIds,
      );
      inspector.render(pendingState);
      companySwitcher.render(pendingState);
      updateHistoryButtons(pendingState);
    });
  });

  window.addEventListener('beforeunload', () => {
    void store.flush();
  });

  const warning = await store.initialize();
  if (warning) showToast(warning);
  await onboarding.initialize();
  zoomControls.fitZoom();
}

void bootstrap();
