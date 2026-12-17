import { describe, expect, it } from 'vitest';
import {
  DEFAULT_META,
  clearAllNodePositions,
  clearNodePositions,
  createDefaultWorkspace,
  findNodeAndParent,
  normalizeTree,
  reparentNode,
  setNodePosition,
  treeHasManualPositions,
  updateNode,
  type MultiCompanyWorkspace,
  type OrgNode,
} from '../../src/domain/index.ts';
import { buildChartPdf } from '../../src/exporters/index.ts';
import {
  buildOrgChartSvgParts,
  computeLayout,
  computeManualCurve,
  connectorCurveToPath,
  groupHasManualPositions,
} from '../../src/layout/index.ts';
import type { WorkspaceStorage } from '../../src/persistence/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';

function manualTree(): OrgNode {
  return {
    id: 'root',
    title: 'GERENCIA GENERAL',
    style: 'primary',
    type: 'line',
    children: [
      {
        id: 'a',
        title: 'ÁREA A',
        style: 'highlight',
        type: 'line',
        position: { x: 120, y: 180 },
        children: [],
      },
      { id: 'b', title: 'ÁREA B', style: 'highlight', type: 'line', children: [] },
      { id: 's', title: 'ASESOR', style: 'soft', type: 'staff', children: [] },
    ],
  };
}

const latin1 = (bytes: Uint8Array): string => String.fromCharCode(...bytes);

class MemoryStorage implements WorkspaceStorage {
  public saved: MultiCompanyWorkspace | null = null;
  public loadWorkspace() {
    return Promise.resolve({ workspace: this.saved, warning: null });
  }
  public saveWorkspace(workspace: MultiCompanyWorkspace) {
    this.saved = workspace;
    return Promise.resolve(null);
  }
}

describe('layout posiciones manuales y conectores', () => {
  it('detecta posiciones manuales propias, de hijos de línea o staff', () => {
    const base = manualTree();
    const layout = computeLayout(base);
    expect(groupHasManualPositions(layout.root)).toBe(true);
    expect(layout.root.lineChildren[0]?.position).toEqual({ x: 120, y: 180 });

    const autoLayout = computeLayout({ ...base, children: base.children.map((child) => ({ ...child, position: undefined })) });
    expect(groupHasManualPositions(autoLayout.root)).toBe(false);

    const own = computeLayout({ ...base, position: { x: 300, y: 20 }, children: [] });
    expect(groupHasManualPositions(own.root)).toBe(true);

    const staffManual = computeLayout({
      ...base,
      children: base.children.map((child) => (child.id === 's' ? { ...child, position: { x: 30, y: 90 } } : child)),
    });
    expect(groupHasManualPositions(staffManual.root)).toBe(true);
  });

  it('calcula curvas Bézier en las cuatro direcciones y serializa el path', () => {
    const source = { x: 100, y: 100, width: 100, height: 50 };
    const right = computeManualCurve(source, { x: 300, y: 100, width: 100, height: 50 });
    expect(right.start).toEqual({ x: 150, y: 125 });
    expect(right.end).toEqual({ x: 250, y: 125 });
    expect(right.c1.x).toBeGreaterThan(150);
    expect(right.c2.x).toBeLessThan(250);

    const left = computeManualCurve(source, { x: -100, y: 110, width: 100, height: 50 });
    expect(left.start.x).toBe(50);
    expect(left.end.x).toBe(-50);
    expect(left.c1.x).toBeLessThan(50);
    expect(left.c2.x).toBeGreaterThan(-50);

    const below = computeManualCurve(source, { x: 100, y: 260, width: 100, height: 50 });
    expect(below.start).toEqual({ x: 100, y: 150 });
    expect(below.end).toEqual({ x: 100, y: 260 });
    expect(below.c1.y).toBeGreaterThan(150);
    expect(below.c2.y).toBeLessThan(260);

    const above = computeManualCurve(source, { x: 100, y: 0, width: 100, height: 50 });
    expect(above.start).toEqual({ x: 100, y: 100 });
    expect(above.end).toEqual({ x: 100, y: 50 });
    expect(above.c1.y).toBeLessThan(100);
    expect(above.c2.y).toBeGreaterThan(50);

    const belowRight = computeManualCurve(source, { x: 420, y: 260, width: 100, height: 50 });
    expect(belowRight.start).toEqual({ x: 100, y: 150 });
    expect(belowRight.end).toEqual({ x: 420, y: 260 });
    expect(belowRight.c1.x).toBe(100);
    expect(belowRight.c2.x).toBe(420);

    const aboveLeft = computeManualCurve(source, { x: -260, y: 0, width: 100, height: 50 });
    expect(aboveLeft.start).toEqual({ x: 100, y: 100 });
    expect(aboveLeft.end).toEqual({ x: -260, y: 50 });
    expect(aboveLeft.c1.x).toBe(100);
    expect(aboveLeft.c2.x).toBe(-260);

    const overlappingBelow = computeManualCurve(source, { x: 100, y: 120, width: 100, height: 50 });
    expect(overlappingBelow.start).toEqual({ x: 100, y: 150 });
    expect(overlappingBelow.end).toEqual({ x: 100, y: 120 });

    const overlappingAbove = computeManualCurve(source, { x: 100, y: 80, width: 100, height: 50 });
    expect(overlappingAbove.start).toEqual({ x: 100, y: 100 });
    expect(overlappingAbove.end).toEqual({ x: 100, y: 130 });

    const path = connectorCurveToPath({
      start: { x: -0, y: 1.005 },
      c1: { x: 2, y: 3 },
      c2: { x: 4, y: 5 },
      end: { x: 6, y: 7 },
    });
    expect(path).toBe('M 0.00 1.00 C 2.00 3.00 4.00 5.00 6.00 7.00');
  });

  it('respeta posiciones manuales sin desplazar el layout automático de hijos y amplía el viewBox', () => {
    const tree: OrgNode = {
      ...manualTree(),
      position: { x: 400, y: 120 },
      children: [
        ...manualTree().children.map((child) =>
          child.id === 's' ? { ...child, position: { x: -180, y: -90 } } : child,
        ),
      ],
    };
    const layout = computeLayout(tree);
    expect(layout.root.x).toBe(400);
    expect(layout.root.y).toBe(120);
    expect(layout.root.lineChildren[0]?.x).toBe(120);
    expect(layout.root.lineChildren[0]?.y).toBe(180);
    expect(layout.root.staffChildren[0]?.x).toBe(-180);
    expect(layout.root.staffChildren[0]?.y).toBe(-90);
    expect(layout.viewBox.x).toBeLessThan(0);
    expect(layout.viewBox.y).toBeLessThan(0);
  });

  it('genera conectores Bézier en SVG y PDF solo cuando hay posiciones manuales', () => {
    const manual = manualTree();
    const manualSvg = buildOrgChartSvgParts(manual).innerSvg;
    expect(manualSvg).toContain('<path class="org-line" d="M ');
    expect(manualSvg).toContain(' C ');
    const manualPdf = latin1(buildChartPdf(manual, DEFAULT_META));
    expect(manualPdf).toContain(' c S');

    const auto: OrgNode = {
      ...manualTree(),
      children: manualTree().children.map((child) => ({ ...child, position: undefined })),
    };
    const autoSvg = buildOrgChartSvgParts(auto).innerSvg;
    expect(autoSvg).not.toContain('<path class="org-line"');
    expect(autoSvg).toContain('<line class="org-line"');
    const autoPdf = latin1(buildChartPdf(auto, DEFAULT_META));
    expect(autoPdf).toContain(' l S');
    expect(autoPdf).not.toContain(' c S');
  });
});

describe('dominio de posiciones manuales', () => {
  it('fija, redondea y elimina posiciones con validaciones', () => {
    const tree = manualTree();
    const moved = setNodePosition(tree, 'b', { x: 10.126, y: -4.556 });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(findNodeAndParent('b', moved.tree)?.node.position).toEqual({ x: 10.13, y: -4.56 });

    const missing = setNodePosition(tree, 'nope', { x: 1, y: 2 });
    expect(missing).toEqual({ ok: false, reason: 'Cargo no encontrado.' });

    const invalid = setNodePosition(tree, 'b', { x: Number.NaN, y: 2 });
    expect(invalid.ok).toBe(false);
    const invalidY = setNodePosition(tree, 'b', { x: 2, y: Number.POSITIVE_INFINITY });
    expect(invalidY.ok).toBe(false);

    const cleared = setNodePosition(moved.tree, 'a', null);
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      expect(findNodeAndParent('a', cleared.tree)?.node.position).toBeUndefined();
    }
    const noop = setNodePosition(tree, 'b', null);
    expect(noop.ok).toBe(true);

    expect(treeHasManualPositions(tree)).toBe(true);
    const allCleared = clearAllNodePositions(tree);
    expect(treeHasManualPositions(allCleared)).toBe(false);
    expect(clearNodePositions(allCleared)).toEqual(allCleared);
  });

  it('conserva la posición al editar otros campos y la limpia al reasignar el subárbol', () => {
    const tree = manualTree();
    const updated = updateNode(tree, 'a', { title: 'ÁREA A EDITADA' });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(findNodeAndParent('a', updated.tree)?.node.position).toEqual({ x: 120, y: 180 });

    const nested: OrgNode = {
      ...tree,
      children: tree.children.map((child) =>
        child.id === 'a'
          ? {
              ...child,
              children: [
                {
                  id: 'a1',
                  title: 'SUBÁREA',
                  style: 'soft',
                  type: 'line',
                  position: { x: 50, y: 333 },
                  children: [],
                },
              ],
            }
          : child,
      ),
    };
    const reparented = reparentNode(nested, 'a', 'b');
    expect(reparented.ok).toBe(true);
    if (reparented.ok) {
      const moved = findNodeAndParent('a', reparented.tree)?.node;
      expect(moved?.position).toBeUndefined();
      expect(findNodeAndParent('a1', reparented.tree)?.node.position).toBeUndefined();
    }
  });

  it('sanea posiciones válidas en la importación y descarta inválidas', () => {
    const valid = normalizeTree({
      ...manualTree(),
      position: { x: 12.5, y: 20 },
      children: [
        { id: 'x', title: 'X', style: 'soft', type: 'staff', position: { x: 1, y: 'no' }, children: [] },
        { id: 'y', title: 'Y', style: 'soft', type: 'staff', position: { x: 3, y: 4, z: 9 }, children: [] },
      ],
    });
    expect(valid?.position).toEqual({ x: 12.5, y: 20 });
    expect(valid?.children[0]?.position).toBeUndefined();
    expect(valid?.children[1]?.position).toEqual({ x: 3, y: 4 });
    expect(normalizeTree({ ...manualTree(), position: 'mala' })?.position).toBeUndefined();
  });

  it('el store mueve posiciones con undo/redo y las restablece', async () => {
    const storage = new MemoryStorage();
    const store = new WorkspaceStore(createDefaultWorkspace(), storage);
    await store.initialize();

    expect(store.resetManualPositions()).toEqual({
      ok: false,
      message: 'No hay posiciones manuales para restablecer.',
    });

    expect(store.moveNodePosition('adm-cert', 321.456, 99.994).ok).toBe(true);
    expect(store.getSnapshot().selectedNodeId).toBe('adm-cert');
    expect(
      findNodeAndParent('adm-cert', store.getSnapshot().activeChart.orgTree)?.node.position,
    ).toEqual({ x: 321.46, y: 99.99 });
    expect(store.getSnapshot().canUndo).toBe(true);

    expect(store.moveNodePosition('nope', 1, 1).ok).toBe(false);

    expect(store.resetManualPositions()).toEqual({ ok: true, message: 'Posiciones restablecidas' });
    expect(treeHasManualPositions(store.getSnapshot().activeChart.orgTree)).toBe(false);

    expect(store.undo().ok).toBe(true);
    expect(treeHasManualPositions(store.getSnapshot().activeChart.orgTree)).toBe(true);
    expect(store.undo().ok).toBe(true);
    expect(treeHasManualPositions(store.getSnapshot().activeChart.orgTree)).toBe(false);
    expect(store.redo().ok).toBe(true);
    expect(treeHasManualPositions(store.getSnapshot().activeChart.orgTree)).toBe(true);
    await store.flush();
    expect(treeHasManualPositions(storage.saved!.companies[0]!.charts[0]!.orgTree)).toBe(true);
  });
});
