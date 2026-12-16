import { describe, expect, it } from 'vitest';
import type { OrgNode } from '../../src/domain/index.ts';
import { buildOrgChartSvgParts, computeLayout } from '../../src/layout/index.ts';

function makeNode(id: string, title: string, children: readonly OrgNode[] = []): OrgNode {
  return { id, title, style: 'primary', type: 'line', children };
}

function buildLargeTree(): OrgNode {
  const departments: OrgNode[] = [];
  for (let dept = 1; dept <= 15; dept += 1) {
    const teams: OrgNode[] = [];
    for (let team = 1; team <= 19; team += 1) {
      teams.push(makeNode(`dept-${dept}-team-${team}`, `EQUIPO ${dept}.${team}`));
    }
    departments.push(makeNode(`dept-${dept}`, `GERENCIA ${dept}`, teams));
  }
  return makeNode('root', 'GERENTE GENERAL', departments);
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

describe('bench layout 301 nodos (E-01)', () => {
  it('mantiene layout < 100 ms y render SVG < 300 ms', () => {
    const tree = buildLargeTree();
    const layoutSamples: number[] = [];
    const renderSamples: number[] = [];
    for (let run = 0; run < 5; run += 1) {
      const layoutStart = performance.now();
      computeLayout(tree);
      layoutSamples.push(performance.now() - layoutStart);

      const renderStart = performance.now();
      buildOrgChartSvgParts(tree, { selectedNodeId: 'root', standalone: false });
      renderSamples.push(performance.now() - renderStart);
    }
    const layoutMs = median(layoutSamples);
    const renderMs = median(renderSamples);
    console.log(`BENCH Web-TS 301 nodos: layout=${layoutMs.toFixed(1)}ms render=${renderMs.toFixed(1)}ms`);
    expect(layoutMs).toBeLessThan(100);
    expect(renderMs).toBeLessThan(300);
  });
});
