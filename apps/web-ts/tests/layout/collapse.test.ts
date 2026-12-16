import { describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import {
  DEFAULT_COMPANY_THEME,
  DEFAULT_META,
  type OrgNode,
} from '../../src/domain/index.ts';
import {
  buildOrgChartSvgParts,
  buildStandaloneSvg,
  computeLayout,
  computeSubtreeMetrics,
  countDescendants,
  type PositionedNode,
} from '../../src/layout/index.ts';
import { renderA4Sheet } from '../../src/ui/a4-sheet-renderer.ts';

function makeTree(): OrgNode {
  return {
    id: 'r',
    title: 'RAIZ',
    style: 'primary',
    type: 'line',
    children: [
      {
        id: 'a',
        title: 'AREA A',
        style: 'primary',
        type: 'line',
        children: [
          { id: 'b', title: 'EQUIPO B', style: 'primary', type: 'line', children: [] },
          { id: 's', title: 'STAFF S', style: 'primary', type: 'staff', children: [] },
        ],
      },
      { id: 'c', title: 'AREA C', style: 'primary', type: 'line', children: [] },
    ],
  };
}

function positions(node: PositionedNode): unknown[] {
  return [
    [node.id, node.x, node.y, node.width, node.height],
    ...node.lineChildren.flatMap(positions),
    ...node.staffChildren.flatMap(positions),
  ];
}

describe('layout colapso de ramas', () => {
  it('cuenta descendientes e ignora ids desconocidos o hojas al colapsar', () => {
    const tree = makeTree();
    expect(countDescendants(tree)).toBe(4);
    expect(countDescendants(tree.children[0]!)).toBe(2);
    expect(countDescendants(tree.children[0]!.children[0]!)).toBe(0);

    const base = computeSubtreeMetrics(tree);
    expect(base.collapsed).toBe(false);
    expect(base.hiddenDescendants).toBe(0);
    expect(computeSubtreeMetrics(tree, new Set())).toEqual(base);
    expect(computeSubtreeMetrics(tree, new Set(['desconocido']))).toEqual(base);

    const leaf = computeSubtreeMetrics(tree, new Set(['b']));
    expect(leaf.collapsed).toBe(false);
    expect(leaf.hiddenDescendants).toBe(0);

    const collapsedRoot = computeSubtreeMetrics(tree, new Set(['a']));
    expect(collapsedRoot.collapsed).toBe(false);
    const collapsed = collapsedRoot.lineChildren[0]!;
    expect(collapsed.collapsed).toBe(true);
    expect(collapsed.hiddenDescendants).toBe(2);
    expect(collapsed.lineChildren).toEqual([]);
    expect(collapsed.staffChildren).toEqual([]);
  });

  it('calcula el layout colapsado igual que el árbol podado', () => {
    const tree = makeTree();
    const base = computeLayout(tree);
    expect(computeLayout(tree, { collapsedNodeIds: new Set() })).toEqual(base);
    expect(computeLayout(tree, { collapsedNodeIds: new Set(['x']) })).toEqual(base);

    const collapsed = computeLayout(tree, { collapsedNodeIds: new Set(['a']) });
    expect(collapsed.root.lineChildren.map((child) => child.id)).toEqual(['a', 'c']);
    const areaA = collapsed.root.lineChildren[0]!;
    expect(areaA.collapsed).toBe(true);
    expect(areaA.hiddenDescendants).toBe(2);
    expect(areaA.lineChildren).toEqual([]);
    expect(areaA.staffChildren).toEqual([]);
    expect(collapsed.root.collapsed).toBe(false);

    const prunedTree: OrgNode = {
      ...tree,
      children: [{ ...tree.children[0]!, children: [] }, tree.children[1]!],
    };
    const pruned = computeLayout(prunedTree);
    expect(collapsed.viewBox).toEqual(pruned.viewBox);
    expect(positions(collapsed.root)).toEqual(positions(pruned.root));

    const rootCollapsed = computeLayout(tree, { collapsedNodeIds: new Set(['r']) });
    expect(rootCollapsed.root.collapsed).toBe(true);
    expect(rootCollapsed.root.hiddenDescendants).toBe(4);
    expect(rootCollapsed.root.lineChildren).toEqual([]);
    expect(rootCollapsed.root.staffChildren).toEqual([]);
  });

  it('dibuja marcador y aria cuando la rama está colapsada', () => {
    const tree = makeTree();
    const { innerSvg, layout } = buildOrgChartSvgParts(tree, {
      collapsedNodeIds: new Set(['a']),
    });
    expect(innerSvg).toContain('data-node-id="a"');
    expect(innerSvg).not.toContain('data-node-id="b"');
    expect(innerSvg).not.toContain('data-node-id="s"');
    expect(innerSvg).toContain('node-collapsed');
    expect(innerSvg).toContain('org-collapse-circle');
    expect(innerSvg).toContain('org-collapse-text');
    expect(innerSvg).toContain('>+2</text>');
    expect(innerSvg).toContain('2 descendientes ocultos');
    expect(innerSvg).toContain('A · 2 descendientes ocultos');
    expect(layout.root.lineChildren[0]?.collapsed).toBe(true);
  });

  it('sin colapsos mantiene el SVG completo y los exports ignoran el colapso', () => {
    const tree = makeTree();
    const full = buildOrgChartSvgParts(tree);
    expect(full.innerSvg).not.toContain('node-collapsed');
    expect(full.innerSvg).not.toContain('org-collapse-marker');
    expect(full.innerSvg).toContain('data-node-id="b"');
    expect(full.innerSvg).toContain('data-node-id="s"');
    expect(full.layout).toEqual(computeLayout(tree));

    const standaloneParts = buildOrgChartSvgParts(tree, {
      standalone: true,
      collapsedNodeIds: new Set(['a']),
    });
    expect(standaloneParts.innerSvg).not.toContain('node-collapsed');
    expect(standaloneParts.innerSvg).toContain('data-node-id="b"');
    expect(standaloneParts.innerSvg).toContain('data-node-id="s"');

    const standaloneDoc = buildStandaloneSvg(tree, {
      collapsedNodeIds: new Set(['a']),
    });
    expect(standaloneDoc.svg).toContain('data-node-id="b"');
    expect(standaloneDoc.svg).not.toContain('node-collapsed');
  });

  it('renderA4Sheet aplica los ids colapsados solo a la vista interactiva', () => {
    document.documentElement.innerHTML = INDEX_HTML;
    const tree = makeTree();
    renderA4Sheet(tree, DEFAULT_META, 'r', DEFAULT_COMPANY_THEME, new Set(['a']));
    const svg = document.getElementById('orgSvg');
    expect(svg?.innerHTML).toContain('node-collapsed');
    expect(svg?.innerHTML).not.toContain('data-node-id="b"');
    expect(document.getElementById('pageIndicator')?.textContent).toBe(
      'El organigrama ocupa 1 página A4',
    );

    renderA4Sheet(tree, DEFAULT_META, 'r', DEFAULT_COMPANY_THEME);
    expect(document.getElementById('orgSvg')?.innerHTML).toContain('data-node-id="b"');
  });
});
