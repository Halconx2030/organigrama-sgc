import { describe, expect, it } from 'vitest';
import { DEFAULT_ORG_DATA, normalizeTree } from '../../src/domain/index.ts';
import { buildOrgChartSvgParts, buildStandaloneSvg, escapeXml } from '../../src/layout/index.ts';

describe('layout/svg-builder', () => {
  it('escapa caracteres XML peligrosos', () => {
    expect(escapeXml('<A & "B" \'C\'>')).toBe('&lt;A &amp; &quot;B&quot; &#39;C&#39;&gt;');
  });

  it('incluye anillo de selección en modo interactivo y lo omite en standalone', () => {
    const interactive = buildOrgChartSvgParts(DEFAULT_ORG_DATA, {
      selectedNodeId: 'sub-operaciones',
    });
    expect(interactive.innerSvg).toContain('selection-ring');

    const standalone = buildStandaloneSvg(DEFAULT_ORG_DATA);
    expect(standalone.svg).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(standalone.svg).not.toContain('selection-ring');
    expect(standalone.svg).toContain('fill="#ffffff"');
  });

  it('renderiza titular truncado, badge, vacante y aria-label de dotación', () => {
    const holderTree = normalizeTree({
      id: 'root',
      title: 'GERENTE GENERAL',
      holder: 'María José Muñoz Rojas',
      positions: 3,
      vacancies: 1,
    });
    expect(holderTree).not.toBeNull();
    const holderSvg = buildStandaloneSvg(holderTree!).svg;
    expect(holderSvg).toContain('<text class="org-subtitle"');
    expect(holderSvg).toContain('María José Muño…');
    expect(holderSvg).toContain('<text class="org-badge"');
    expect(holderSvg).toContain('>2/3<');
    expect(holderSvg).toContain('<text class="org-subtitle"');
    expect(holderSvg).not.toContain('org-subtitle-vacancy"');
    expect(holderSvg).toContain('class="node-group node-vacancy"');
    expect(holderSvg).toContain('· 2/3 ocupados');

    const vacancyTree = normalizeTree({
      id: 'root',
      title: 'GERENTE GENERAL',
      positions: 2,
      vacancies: 2,
    });
    expect(vacancyTree).not.toBeNull();
    const vacancySvg = buildStandaloneSvg(vacancyTree!).svg;
    expect(vacancySvg).toContain('<text class="org-subtitle org-subtitle-vacancy"');
    expect(vacancySvg).toContain('>Vacante<');
    expect(vacancySvg).toContain('>0/2<');
    expect(vacancySvg).toContain('class="node-group node-vacancy"');
    expect(vacancySvg).toContain('· 0/2 ocupados');

    const selectedVacancy = buildOrgChartSvgParts(vacancyTree!, {
      selectedNodeId: 'root',
    }).innerSvg;
    expect(selectedVacancy).toContain('class="node-group node-selected node-vacancy"');

    const badgeOnlyTree = normalizeTree({
      id: 'root',
      title: 'GERENTE GENERAL',
      positions: 4,
      vacancies: 0,
    });
    expect(badgeOnlyTree).not.toBeNull();
    const badgeOnlySvg = buildStandaloneSvg(badgeOnlyTree!).svg;
    expect(badgeOnlySvg).toContain('<text class="org-badge"');
    expect(badgeOnlySvg).not.toContain('<text class="org-subtitle"');
    expect(badgeOnlySvg).toContain('· 4/4 ocupados');

    const plainSvg = buildStandaloneSvg(DEFAULT_ORG_DATA).svg;
    expect(plainSvg).not.toContain('<text class="org-subtitle"');
    expect(plainSvg).not.toContain('<text class="org-badge"');
    expect(plainSvg).not.toContain('ocupados');
  });

  it('aplica paleta personalizada de empresa', () => {
    const standalone = buildStandaloneSvg(DEFAULT_ORG_DATA, {
      theme: {
        primaryColor: '#fde68a',
        highlightColor: '#f59e0b',
        softColor: '#fef3c7',
      },
    });
    expect(standalone.svg).toContain('#fde68a');
    expect(standalone.svg).toContain('#f59e0b');
    expect(standalone.svg).toContain('#fef3c7');
  });
});
