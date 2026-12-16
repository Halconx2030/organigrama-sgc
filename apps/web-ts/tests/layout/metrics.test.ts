import { describe, expect, it } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import { DEFAULT_ORG_DATA, normalizeTree } from '../../src/domain/index.ts';
import { BUS_OFFSET, computeLayout, type PositionedNode } from '../../src/layout/index.ts';

interface RectBox {
  readonly id: string;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function collectAllBoxes(node: PositionedNode, acc: RectBox[] = []): RectBox[] {
  acc.push({
    id: node.id,
    left: node.x - node.width / 2,
    right: node.x + node.width / 2,
    top: node.y,
    bottom: node.y + node.height,
  });
  for (const st of node.staffChildren) {
    acc.push({
      id: st.id,
      left: st.x - st.width / 2,
      right: st.x + st.width / 2,
      top: st.y,
      bottom: st.y + st.height,
    });
  }
  for (const child of node.lineChildren) {
    collectAllBoxes(child, acc);
  }
  return acc;
}

function assertNoOverlaps(root: PositionedNode): void {
  const boxes = collectAllBoxes(root);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const overlapX = a.left < b.right && a.right > b.left;
      const overlapY = a.top < b.bottom && a.bottom > b.top;
      expect(overlapX && overlapY, `Solapamiento entre ${a.id} y ${b.id}`).toBe(false);
    }
  }
}

function assertBusLinesClearStaff(node: PositionedNode): void {
  if (node.lineChildren.length > 0) {
    const busY = node.lineChildren[0]!.y - BUS_OFFSET;
    for (const st of node.staffChildren) {
      expect(busY > st.y + st.height, `busY cruza staff ${st.id}`).toBe(true);
    }
  }
  for (const child of node.lineChildren) {
    assertBusLinesClearStaff(child);
  }
}

describe('layout/metrics', () => {
  it('posiciona DEFAULT_ORG_DATA con 0 solapamientos AABB y 0 cruces busY', () => {
    const layout = computeLayout(DEFAULT_ORG_DATA);
    assertNoOverlaps(layout.root);
    assertBusLinesClearStaff(layout.root);
    expect(layout.viewBox.width).toBeGreaterThanOrEqual(900);
    expect(layout.viewBox.height).toBeGreaterThanOrEqual(420);
  });

  it('propaga titular, dotación y vacantes al layout de raíz, línea y staff', () => {
    const staffingTree = normalizeTree(goldenTrees.staffingTree);
    expect(staffingTree).not.toBeNull();
    const layout = computeLayout(staffingTree!);
    expect(layout.root.holder).toBe('María José Muñoz');
    expect(layout.root.positions).toBe(1);
    expect(layout.root.vacancies).toBe(0);
    const lineChild = layout.root.lineChildren[0];
    expect(lineChild?.holder).toBe('Andrés Peña');
    expect(lineChild?.positions).toBe(2);
    expect(lineChild?.vacancies).toBe(1);
    const staffChild = layout.root.staffChildren[0];
    expect(staffChild?.id).toBe('staff-analista');
    expect(staffChild?.holder).toBeUndefined();
    expect(staffChild?.positions).toBe(2);
    expect(staffChild?.vacancies).toBe(2);
  });

  it('posiciona árbol de estrés de 5 niveles con staff sin solapamientos', () => {
    const stressTree = normalizeTree(goldenTrees.stressTree5Levels);
    expect(stressTree).not.toBeNull();
    const layout = computeLayout(stressTree!);
    assertNoOverlaps(layout.root);
    assertBusLinesClearStaff(layout.root);
  });
});
