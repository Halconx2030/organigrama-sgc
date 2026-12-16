import { cloneDeep, type DocumentMeta, type OrgNode } from '../domain/index.ts';

export const MAX_UNDO_HISTORY = 40;

export interface HistorySnapshot {
  readonly orgTree: OrgNode;
  readonly docMeta: DocumentMeta;
  readonly selectedNodeId: string;
}

interface ChartHistoryStacks {
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];
}

/**
 * Administra pilas independientes de Deshacer/Rehacer por cada organigrama (máximo 40 pasos).
 */
export class HistoryManager {
  private readonly stacksByChart = new Map<string, ChartHistoryStacks>();

  private getOrCreateStacks(chartId: string): ChartHistoryStacks {
    let stacks = this.stacksByChart.get(chartId);
    if (!stacks) {
      stacks = { undoStack: [], redoStack: [] };
      this.stacksByChart.set(chartId, stacks);
    }
    return stacks;
  }

  public canUndo(chartId: string): boolean {
    return this.getOrCreateStacks(chartId).undoStack.length > 0;
  }

  public canRedo(chartId: string): boolean {
    return this.getOrCreateStacks(chartId).redoStack.length > 0;
  }

  public pushSnapshot(chartId: string, snapshot: HistorySnapshot): void {
    const stacks = this.getOrCreateStacks(chartId);
    stacks.undoStack.push({
      orgTree: cloneDeep(snapshot.orgTree),
      docMeta: cloneDeep(snapshot.docMeta),
      selectedNodeId: snapshot.selectedNodeId,
    });
    if (stacks.undoStack.length > MAX_UNDO_HISTORY) {
      stacks.undoStack.shift();
    }
    stacks.redoStack = [];
  }

  public undo(chartId: string, current: HistorySnapshot): HistorySnapshot | null {
    const stacks = this.getOrCreateStacks(chartId);
    const previous = stacks.undoStack.pop();
    if (!previous) return null;

    stacks.redoStack.push({
      orgTree: cloneDeep(current.orgTree),
      docMeta: cloneDeep(current.docMeta),
      selectedNodeId: current.selectedNodeId,
    });
    return cloneDeep(previous);
  }

  public redo(chartId: string, current: HistorySnapshot): HistorySnapshot | null {
    const stacks = this.getOrCreateStacks(chartId);
    const next = stacks.redoStack.pop();
    if (!next) return null;

    stacks.undoStack.push({
      orgTree: cloneDeep(current.orgTree),
      docMeta: cloneDeep(current.docMeta),
      selectedNodeId: current.selectedNodeId,
    });
    return cloneDeep(next);
  }

  public clearChart(chartId: string): void {
    this.stacksByChart.delete(chartId);
  }

  public clearAll(): void {
    this.stacksByChart.clear();
  }
}
