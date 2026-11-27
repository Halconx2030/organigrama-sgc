import { describe, expect, it } from 'vitest';
import { DEFAULT_ORG_DATA } from '../../src/domain/index.ts';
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
