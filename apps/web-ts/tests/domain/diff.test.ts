import { describe, expect, it } from 'vitest';
import fixture from '../../../../shared/schemas/diff-fixtures.json' with { type: 'json' };
import { diffTrees, normalizeTree, type OrgNode } from '../../src/domain/index.ts';

function node(partial: Partial<OrgNode> & Pick<OrgNode, 'id' | 'title'>): OrgNode {
  return {
    style: 'primary',
    type: 'line',
    children: [],
    ...partial,
  };
}

describe('domain/diffTrees', () => {
  it('reproduce el fixture compartido entre ambos stacks', () => {
    const before = normalizeTree(fixture.before);
    const after = normalizeTree(fixture.after);
    expect(before).not.toBeNull();
    expect(after).not.toBeNull();
    expect(diffTrees(before!, after!)).toEqual(fixture.expected);
  });

  it('devuelve un diff vacío para árboles idénticos', () => {
    const tree = node({ id: 'r', title: 'RAÍZ', children: [node({ id: 'a', title: 'ÁREA' })] });
    expect(diffTrees(tree, tree)).toEqual({ added: [], removed: [], moved: [], updated: [] });
  });

  it('detecta reemplazo de raíz como alta y baja sin padres', () => {
    const before = node({ id: 'r1', title: 'ANTERIOR' });
    const after = node({ id: 'r2', title: 'NUEVA' });
    expect(diffTrees(before, after)).toEqual({
      added: [{ id: 'r2', title: 'NUEVA', parentId: null }],
      removed: [{ id: 'r1', title: 'ANTERIOR', parentId: null }],
      moved: [],
      updated: [],
    });
  });

  it('ordena campos modificados y detecta cambios de estilo, tipo, titular y dotación', () => {
    const before = node({
      id: 'r',
      title: 'RAÍZ',
      children: [
        node({
          id: 'a',
          title: 'ÁREA A',
          style: 'primary',
          holder: 'Ana Pérez',
          positions: 2,
          vacancies: 0,
        }),
      ],
    });
    const after = node({
      id: 'r',
      title: 'RAÍZ',
      children: [
        node({
          id: 'a',
          title: 'ÁREA A',
          style: 'highlight',
          type: 'staff',
          holder: 'Luis Soto',
          positions: 3,
          vacancies: 1,
        }),
      ],
    });
    expect(diffTrees(before, after).updated).toEqual([
      { id: 'a', fields: ['style', 'type', 'holder', 'positions', 'vacancies'] },
    ]);
  });
});
