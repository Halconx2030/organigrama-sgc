import { describe, expect, it } from 'vitest';
import { DEFAULT_META, DEFAULT_ORG_DATA, updateNode } from '../../src/domain/index.ts';
import { HistoryManager, MAX_UNDO_HISTORY } from '../../src/state/index.ts';

describe('state/history', () => {
  it('gestiona undo/redo secuencial y limpia redoStack al mutar', () => {
    const history = new HistoryManager();
    const chartId = 'chart-1';
    expect(history.canUndo(chartId)).toBe(false);

    history.pushSnapshot(chartId, {
      orgTree: DEFAULT_ORG_DATA,
      docMeta: DEFAULT_META,
      selectedNodeId: 'root',
    });
    expect(history.canUndo(chartId)).toBe(true);

    const modified = updateNode(DEFAULT_ORG_DATA, 'asist-com', { title: 'MODIFICADO' });
    expect(modified.ok).toBe(true);
    if (!modified.ok) return;

    const undone = history.undo(chartId, {
      orgTree: modified.tree,
      docMeta: DEFAULT_META,
      selectedNodeId: 'asist-com',
    });
    expect(undone?.orgTree.id).toBe('root');
    expect(history.canRedo(chartId)).toBe(true);

    const redone = history.redo(chartId, {
      orgTree: DEFAULT_ORG_DATA,
      docMeta: DEFAULT_META,
      selectedNodeId: 'root',
    });
    expect(redone?.selectedNodeId).toBe('asist-com');
  });

  it('respeta el límite máximo de 40 pasos', () => {
    const history = new HistoryManager();
    const chartId = 'chart-limit';
    for (let i = 0; i < MAX_UNDO_HISTORY + 10; i++) {
      history.pushSnapshot(chartId, {
        orgTree: DEFAULT_ORG_DATA,
        docMeta: { ...DEFAULT_META, version: String(i) },
        selectedNodeId: 'root',
      });
    }
    let count = 0;
    while (history.canUndo(chartId)) {
      history.undo(chartId, {
        orgTree: DEFAULT_ORG_DATA,
        docMeta: DEFAULT_META,
        selectedNodeId: 'root',
      });
      count++;
    }
    expect(count).toBe(MAX_UNDO_HISTORY);
  });
});
