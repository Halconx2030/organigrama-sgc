import {
  DEFAULT_META,
  DEFAULT_ORG_DATA,
  addChildNode,
  clearAllNodePositions,
  cloneDeep,
  createChart,
  createChartFromTemplate,
  createCompany,
  createDefaultWorkspace,
  deleteChart,
  deleteCompany,
  deleteNode,
  duplicateBranch as duplicateBranchDomain,
  duplicateChart,
  duplicateCompany,
  findNodeAndParent,
  getActiveChart,
  getActiveCompany,
  isDescendant,
  moveSibling,
  renameChart,
  reparentNode,
  setNodePosition,
  switchChart,
  switchCompany,
  treeHasManualPositions,
  updateActiveChartContent,
  updateCompany,
  updateNode,
  type CompanyProfile,
  type CreateCompanyInput,
  type DocumentMeta,
  type MultiCompanyWorkspace,
  type NodePatch,
  type OrgChartEntry,
  type OrgNode,
  type RelationType,
  type UpdateCompanyInput,
} from '../domain/index.ts';
import type {
  BackupStorage,
  RevisionStorage,
  StoredAutoBackup,
  WorkspaceStorage,
} from '../persistence/indexeddb-storage.ts';
import { HistoryManager } from './history.ts';

export type StoreListener = (state: StoreSnapshot) => void;

export type SaveStatus = 'saved' | 'saving' | 'error';

export interface StoreSnapshot {
  readonly workspace: MultiCompanyWorkspace;
  readonly activeCompany: CompanyProfile;
  readonly activeChart: OrgChartEntry;
  readonly selectedNodeId: string;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly saveStatus: SaveStatus;
  readonly collapsedNodeIds: ReadonlySet<string>;
}

export interface ActionFeedback {
  readonly ok: boolean;
  readonly message?: string;
}

function collectAncestorIds(tree: OrgNode, targetId: string, path: string[] = []): string[] | null {
  if (tree.id === targetId) return path;
  for (const child of tree.children) {
    const found = collectAncestorIds(child, targetId, [...path, tree.id]);
    if (found) return found;
  }
  return null;
}

function expandAncestorsFor(
  collapsed: ReadonlySet<string>,
  tree: OrgNode,
  targetId: string,
): ReadonlySet<string> {
  if (collapsed.size === 0) return collapsed;
  const ancestors = collectAncestorIds(tree, targetId);
  if (!ancestors || !ancestors.some((id) => collapsed.has(id))) return collapsed;
  const next = new Set(collapsed);
  for (const id of ancestors) next.delete(id);
  return next;
}

function pruneCollapsedIds(
  collapsed: ReadonlySet<string>,
  tree: OrgNode,
): ReadonlySet<string> {
  if (collapsed.size === 0) return collapsed;
  const next = new Set<string>();
  for (const id of collapsed) {
    const found = findNodeAndParent(id, tree);
    if (found && found.node.children.length > 0) next.add(id);
  }
  return next.size === collapsed.size ? collapsed : next;
}

function collectCollapsibleIds(tree: OrgNode, acc: string[] = []): string[] {
  if (tree.children.length > 0) acc.push(tree.id);
  for (const child of tree.children) collectCollapsibleIds(child, acc);
  return acc;
}

function isRevisionStorage(
  storage: WorkspaceStorage,
): storage is WorkspaceStorage & RevisionStorage {
  return typeof (storage as Partial<RevisionStorage>).addRevision === 'function';
}

function isBackupStorage(storage: WorkspaceStorage): storage is WorkspaceStorage & BackupStorage {
  return typeof (storage as Partial<BackupStorage>).saveAutoBackup === 'function';
}

function revisionMetadata(docMeta: DocumentMeta): {
  readonly version: string;
  readonly description: string;
  readonly responsible: string;
  readonly revisionDate: string;
} {
  const last = docMeta.versions[docMeta.versions.length - 1];
  return {
    version: docMeta.version,
    description: last?.desc || 'Cambio guardado',
    responsible: last?.resp || docMeta.reviewedBy,
    revisionDate: last?.date || docMeta.date,
  };
}

/**
 * Almacén reactivo central que coordina dominio, historial Undo/Redo y persistencia.
 */
export class WorkspaceStore {
  private static readonly SAVE_DEBOUNCE_MS = 250;

  private workspace: MultiCompanyWorkspace;
  private selectedNodeId = 'sub-operaciones';
  private readonly history = new HistoryManager();
  private readonly listeners = new Set<StoreListener>();
  private readonly storage: WorkspaceStorage | null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saveQueue: Promise<void> = Promise.resolve();
  private saveErrorHandler: ((message: string) => void) | null = null;
  private saveStatus: SaveStatus = 'saved';
  private collapsedNodeIds: ReadonlySet<string> = new Set<string>();
  private pendingAutoBackups: Array<{
    readonly reason: string;
    readonly workspace: MultiCompanyWorkspace;
  }> = [];

  public constructor(initialWorkspace?: MultiCompanyWorkspace, storage: WorkspaceStorage | null = null) {
    this.workspace = initialWorkspace ?? createDefaultWorkspace();
    this.storage = storage;
    this.ensureValidSelection();
  }

  public async initialize(): Promise<string | null> {
    if (!this.storage) return null;
    const loaded = await this.storage.loadWorkspace();
    if (loaded.workspace) {
      this.workspace = loaded.workspace;
      this.ensureValidSelection();
      this.notify();
    }
    await this.recordRevisions(this.storage, this.workspace);
    return loaded.warning;
  }

  public subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setSaveErrorHandler(handler: (message: string) => void): void {
    this.saveErrorHandler = handler;
  }

  /** Fuerza el guardado pendiente y espera a que la cola termine. */
  public async flush(): Promise<void> {
    const hadPending = this.saveTimer !== null;
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (hadPending) this.enqueueSave();
    await this.saveQueue;
  }

  public async listAutoBackups(): Promise<StoredAutoBackup[]> {
    const storage = this.storage;
    if (!storage || !isBackupStorage(storage)) return [];
    try {
      return await storage.listAutoBackups();
    } catch {
      return [];
    }
  }

  public async getAutoBackup(backupId: string): Promise<StoredAutoBackup | null> {
    const storage = this.storage;
    if (!storage || !isBackupStorage(storage)) return null;
    try {
      return await storage.getAutoBackup(backupId);
    } catch {
      return null;
    }
  }

  public async restoreAutoBackup(backupId: string): Promise<ActionFeedback> {
    const backup = await this.getAutoBackup(backupId);
    if (!backup) return { ok: false, message: 'Respaldo no encontrado.' };
    this.replaceWorkspace(cloneDeep(backup.workspace));
    return { ok: true, message: 'Respaldo restaurado' };
  }

  public getSnapshot(): StoreSnapshot {
    const activeCompany = getActiveCompany(this.workspace);
    const activeChart = getActiveChart(this.workspace);
    return {
      workspace: this.workspace,
      activeCompany,
      activeChart,
      selectedNodeId: this.selectedNodeId,
      canUndo: this.history.canUndo(activeChart.chartId),
      canRedo: this.history.canRedo(activeChart.chartId),
      saveStatus: this.saveStatus,
      collapsedNodeIds: this.collapsedNodeIds,
    };
  }

  public selectNode(nodeId: string): void {
    const chart = getActiveChart(this.workspace);
    if (!findNodeAndParent(nodeId, chart.orgTree)) return;
    this.collapsedNodeIds = expandAncestorsFor(this.collapsedNodeIds, chart.orgTree, nodeId);
    this.selectedNodeId = nodeId;
    this.notify();
  }

  public toggleCollapsed(nodeId: string): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const found = findNodeAndParent(nodeId, chart.orgTree);
    if (!found) return { ok: false, message: 'Cargo no encontrado.' };
    if (found.node.children.length === 0) {
      return { ok: false, message: 'Este cargo no tiene ramas para colapsar.' };
    }
    const next = new Set(this.collapsedNodeIds);
    if (next.has(nodeId)) {
      next.delete(nodeId);
      this.collapsedNodeIds = next;
      this.notify();
      return { ok: true, message: 'Rama expandida' };
    }
    next.add(nodeId);
    this.collapsedNodeIds = next;
    if (this.selectedNodeId !== nodeId && isDescendant(found.node, this.selectedNodeId)) {
      this.selectedNodeId = nodeId;
    }
    this.notify();
    return { ok: true, message: 'Rama colapsada' };
  }

  public collapseAll(): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const ids = collectCollapsibleIds(chart.orgTree);
    if (ids.length === 0) return { ok: false, message: 'No hay ramas para colapsar.' };
    this.collapsedNodeIds = new Set(ids);
    if (this.selectedNodeId !== chart.orgTree.id) this.selectedNodeId = chart.orgTree.id;
    this.notify();
    return { ok: true, message: 'Ramas colapsadas' };
  }

  public expandAll(): ActionFeedback {
    if (this.collapsedNodeIds.size === 0) {
      return { ok: true, message: 'No hay ramas colapsadas.' };
    }
    this.collapsedNodeIds = new Set<string>();
    this.notify();
    return { ok: true, message: 'Ramas expandidas' };
  }

  public updateSelectedNode(patch: NodePatch, recordUndo = true): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const result = updateNode(chart.orgTree, this.selectedNodeId, patch);
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    if (recordUndo) {
      this.pushCurrentSnapshot();
    }
    this.workspace = updateActiveChartContent(this.workspace, result.tree, chart.docMeta);
    this.commitAndNotify();
    return { ok: true };
  }

  public moveSelectedSibling(direction: -1 | 1): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const result = moveSibling(chart.orgTree, this.selectedNodeId, direction);
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(this.workspace, result.tree, chart.docMeta);
    this.commitAndNotify();
    return { ok: true, message: 'Orden actualizado' };
  }

  public reparent(nodeId: string, newParentId: string): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const source = findNodeAndParent(nodeId, chart.orgTree);
    const target = findNodeAndParent(newParentId, chart.orgTree);
    const result = reparentNode(chart.orgTree, nodeId, newParentId);
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(this.workspace, result.tree, chart.docMeta);
    this.selectedNodeId = nodeId;
    this.commitAndNotify();
    return {
      ok: true,
      message: `"${source?.node.title ?? ''}" reasignado a "${target?.node.title ?? ''}"`,
    };
  }

  public moveNodePosition(nodeId: string, x: number, y: number): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const result = setNodePosition(chart.orgTree, nodeId, { x, y });
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(this.workspace, result.tree, chart.docMeta);
    this.selectedNodeId = nodeId;
    this.commitAndNotify();
    return { ok: true };
  }

  public resetManualPositions(): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    if (!treeHasManualPositions(chart.orgTree)) {
      return { ok: false, message: 'No hay posiciones manuales para restablecer.' };
    }
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(
      this.workspace,
      clearAllNodePositions(chart.orgTree),
      chart.docMeta,
    );
    this.commitAndNotify();
    return { ok: true, message: 'Posiciones restablecidas' };
  }

  public addChild(relationType: RelationType): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const result = addChildNode(chart.orgTree, this.selectedNodeId, relationType);
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(this.workspace, result.tree, chart.docMeta);
    this.selectedNodeId = result.affectedNodeId;
    this.commitAndNotify();
    return {
      ok: true,
      message:
        relationType === 'staff'
          ? 'Cargo Staff agregado y reorganizado'
          : 'Nueva área agregada y reorganizada',
    };
  }

  public deleteSelectedNode(): ActionFeedback {
    return this.deleteNodeById(this.selectedNodeId);
  }

  public deleteNodeById(nodeId: string): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const result = deleteNode(chart.orgTree, nodeId);
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(this.workspace, result.tree, chart.docMeta);
    this.selectedNodeId = result.affectedNodeId;
    this.commitAndNotify();
    return { ok: true, message: 'Cargo eliminado y organigrama reajustado' };
  }

  public duplicateBranch(nodeId: string): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const source = findNodeAndParent(nodeId, chart.orgTree);
    const result = duplicateBranchDomain(chart.orgTree, nodeId);
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(this.workspace, result.tree, chart.docMeta);
    this.selectedNodeId = result.affectedNodeId;
    this.commitAndNotify();
    return {
      ok: true,
      message: `Rama "${source?.node.title ?? ''}" duplicada`,
    };
  }

  public updateMeta(nextMeta: DocumentMeta): void {
    const chart = getActiveChart(this.workspace);
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(this.workspace, chart.orgTree, nextMeta);
    this.commitAndNotify();
  }

  public resetActiveChartToDefault(): void {
    this.queueAutoBackup('before-reset');
    const company = getActiveCompany(this.workspace);
    this.pushCurrentSnapshot();
    const resetMeta: DocumentMeta = {
      ...cloneDeep(DEFAULT_META),
      logo: company.defaultLogoText || DEFAULT_META.logo,
      logoImage: company.defaultLogoImage ?? '',
    };
    this.workspace = updateActiveChartContent(
      this.workspace,
      cloneDeep(DEFAULT_ORG_DATA),
      resetMeta,
    );
    this.selectedNodeId = 'sub-operaciones';
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public replaceActiveChart(orgTree: OrgNode, docMeta?: DocumentMeta): void {
    this.queueAutoBackup('before-replace');
    const current = getActiveChart(this.workspace);
    this.pushCurrentSnapshot();
    this.workspace = updateActiveChartContent(
      this.workspace,
      orgTree,
      docMeta ?? current.docMeta,
    );
    this.selectedNodeId = orgTree.id;
    this.commitAndNotify();
  }

  public replaceWorkspace(nextWorkspace: MultiCompanyWorkspace): void {
    this.queueAutoBackup('before-import');
    this.history.clearAll();
    this.workspace = nextWorkspace;
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public undo(): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const previous = this.history.undo(chart.chartId, {
      orgTree: chart.orgTree,
      docMeta: chart.docMeta,
      selectedNodeId: this.selectedNodeId,
    });
    if (!previous) return { ok: false };
    this.workspace = updateActiveChartContent(this.workspace, previous.orgTree, previous.docMeta);
    this.selectedNodeId = findNodeAndParent(previous.selectedNodeId, previous.orgTree)
      ? previous.selectedNodeId
      : previous.orgTree.id;
    this.commitAndNotify();
    return { ok: true, message: 'Cambio deshecho' };
  }

  public redo(): ActionFeedback {
    const chart = getActiveChart(this.workspace);
    const next = this.history.redo(chart.chartId, {
      orgTree: chart.orgTree,
      docMeta: chart.docMeta,
      selectedNodeId: this.selectedNodeId,
    });
    if (!next) return { ok: false };
    this.workspace = updateActiveChartContent(this.workspace, next.orgTree, next.docMeta);
    this.selectedNodeId = findNodeAndParent(next.selectedNodeId, next.orgTree)
      ? next.selectedNodeId
      : next.orgTree.id;
    this.commitAndNotify();
    return { ok: true, message: 'Cambio rehecho' };
  }

  public createCompanyProfile(input: CreateCompanyInput): void {
    this.workspace = createCompany(this.workspace, input);
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public updateCompanyProfile(companyId: string, patch: UpdateCompanyInput): void {
    this.workspace = updateCompany(this.workspace, companyId, patch);
    this.commitAndNotify();
  }

  public deleteCompanyProfile(companyId: string): ActionFeedback {
    const company = this.workspace.companies.find((c) => c.companyId === companyId);
    const result = deleteCompany(this.workspace, companyId);
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    for (const chart of company?.charts ?? []) {
      this.history.clearChart(chart.chartId);
    }
    this.workspace = result.workspace;
    this.ensureValidSelection();
    this.commitAndNotify();
    return { ok: true, message: 'Empresa eliminada' };
  }

  public selectCompany(companyId: string): void {
    this.workspace = switchCompany(this.workspace, companyId);
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public selectChart(chartId: string): void {
    this.workspace = switchChart(this.workspace, chartId);
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public createChartEntry(name: string): void {
    this.workspace = createChart(this.workspace, name);
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public duplicateChartEntry(chartId: string): void {
    this.workspace = duplicateChart(this.workspace, chartId);
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public createChartFromTemplateEntry(templateId: string, name?: string): void {
    this.workspace = createChartFromTemplate(this.workspace, templateId, name);
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public duplicateCompanyProfile(companyId: string): void {
    this.workspace = duplicateCompany(this.workspace, companyId);
    this.ensureValidSelection();
    this.commitAndNotify();
  }

  public renameChartEntry(chartId: string, name: string): void {
    this.workspace = renameChart(this.workspace, chartId, name);
    this.commitAndNotify();
  }

  public deleteChartEntry(chartId: string): ActionFeedback {
    const result = deleteChart(this.workspace, chartId);
    if (!result.ok) {
      return { ok: false, message: result.reason };
    }
    this.history.clearChart(chartId);
    this.workspace = result.workspace;
    this.ensureValidSelection();
    this.commitAndNotify();
    return { ok: true, message: 'Organigrama eliminado' };
  }

  public pushSnapshotForPendingEdit(): void {
    this.pushCurrentSnapshot();
  }

  private pushCurrentSnapshot(): void {
    const chart = getActiveChart(this.workspace);
    this.history.pushSnapshot(chart.chartId, {
      orgTree: chart.orgTree,
      docMeta: chart.docMeta,
      selectedNodeId: this.selectedNodeId,
    });
  }

  private ensureValidSelection(): void {
    const chart = getActiveChart(this.workspace);
    if (!findNodeAndParent(this.selectedNodeId, chart.orgTree)) {
      this.selectedNodeId = findNodeAndParent('sub-operaciones', chart.orgTree)
        ? 'sub-operaciones'
        : chart.orgTree.id;
    }
  }

  private commitAndNotify(): void {
    const chart = getActiveChart(this.workspace);
    this.collapsedNodeIds = expandAncestorsFor(
      pruneCollapsedIds(this.collapsedNodeIds, chart.orgTree),
      chart.orgTree,
      this.selectedNodeId,
    );
    const notifiedBySaveStatus = this.scheduleSave();
    if (!notifiedBySaveStatus) this.notify();
  }

  private scheduleSave(): boolean {
    if (!this.storage) return false;
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.enqueueSave();
    }, WorkspaceStore.SAVE_DEBOUNCE_MS);
    if (this.saveStatus !== 'saving') {
      this.saveStatus = 'saving';
      this.notify();
      return true;
    }
    return false;
  }

  private enqueueSave(): void {
    const storage = this.storage;
    if (!storage) return;
    const snapshot = this.workspace;
    this.saveQueue = this.saveQueue
      .then(async () => {
        this.setSaveStatus('saving');
        await this.persistPendingAutoBackups(storage);
        const warning = await storage.saveWorkspace(snapshot);
        if (warning) {
          this.saveErrorHandler?.(warning);
          this.setSaveStatus('error');
        } else {
          await this.recordRevisions(storage, snapshot);
          this.setSaveStatus('saved');
        }
      })
      .catch(() => {
        this.saveErrorHandler?.('No se pudo guardar el espacio de trabajo.');
        this.setSaveStatus('error');
      });
  }

  private queueAutoBackup(reason: string): void {
    if (!this.storage || !isBackupStorage(this.storage)) return;
    this.pendingAutoBackups.push({ reason, workspace: cloneDeep(this.workspace) });
  }

  private async persistPendingAutoBackups(storage: WorkspaceStorage): Promise<void> {
    if (!isBackupStorage(storage)) {
      this.pendingAutoBackups = [];
      return;
    }
    const pending = this.pendingAutoBackups.splice(0);
    for (const item of pending) {
      try {
        await storage.saveAutoBackup(item.reason, item.workspace);
      } catch {
        // Los respaldos automáticos son auxiliares: un fallo no bloquea el guardado.
      }
    }
  }

  private async recordRevisions(
    storage: WorkspaceStorage,
    snapshot: MultiCompanyWorkspace,
  ): Promise<void> {
    if (!isRevisionStorage(storage)) return;
    try {
      for (const company of snapshot.companies) {
        for (const chart of company.charts) {
          await storage.addRevision({
            chartId: chart.chartId,
            ...revisionMetadata(chart.docMeta),
            orgTree: cloneDeep(chart.orgTree),
            docMeta: cloneDeep(chart.docMeta),
          });
        }
      }
    } catch {
      // Las revisiones son auxiliares: un fallo no debe impedir guardar el workspace.
    }
  }

  private setSaveStatus(status: SaveStatus): void {
    if (this.saveStatus === status) return;
    this.saveStatus = status;
    this.notify();
  }

  private notify(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
