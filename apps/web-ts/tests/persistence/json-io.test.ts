import { describe, expect, it } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import {
  normalizeWorkspaceV2,
  parseImportedPayload,
  serializeChartV1,
  serializeWorkspaceV2,
} from '../../src/persistence/index.ts';

describe('persistence/json-io', () => {
  it('serializa y parsea workspace v2 multi-empresa', () => {
    const ws = createDefaultWorkspace();
    const json = serializeWorkspaceV2(ws);
    const parsed = parseImportedPayload(json);
    expect(parsed?.kind).toBe('workspace-v2');
    if (parsed?.kind !== 'workspace-v2') return;
    expect(parsed.workspace.companies[0]?.name).toBe('Mi Empresa');
  });

  it('serializa y parsea formato v1 legado', () => {
    const ws = createDefaultWorkspace();
    const chart = ws.companies[0]!.charts[0]!;
    const v1Json = serializeChartV1(chart.orgTree, chart.docMeta);
    const parsedV1 = parseImportedPayload(v1Json);
    expect(parsedV1?.kind).toBe('chart-v1');

    const legacyParsed = parseImportedPayload(JSON.stringify(goldenTrees.legacyV1Doc));
    expect(legacyParsed?.kind).toBe('chart-v1');
    if (legacyParsed?.kind !== 'chart-v1') return;
    expect(legacyParsed.docMeta?.preparedBy).toBe('Juan Pérez');
  });

  it('rechaza JSON corrupto o esquema inválido', () => {
    expect(parseImportedPayload('{invalid')).toBeNull();
    expect(parseImportedPayload('null')).toBeNull();
    expect(parseImportedPayload('[]')).toBeNull();
    expect(parseImportedPayload('{"orgTree":{"id":"sin-titulo"}}')).toBeNull();
    expect(normalizeWorkspaceV2({ schemaVersion: 2, companies: [] })).toBeNull();
  });

  it('normaliza empresas y organigramas con IDs duplicados o inválidos', () => {
    const raw = {
      schemaVersion: 2,
      activeCompanyId: 'empresa-b',
      activeChartId: 'chart-b',
      companies: [
        {
          companyId: 'empresa-a',
          name: 'A',
          taxId: '',
          defaultLogoText: 'A',
          defaultLogoImage: '',
          theme: { primaryColor: '#112233', highlightColor: '#223344', softColor: '#334455' },
          charts: [
            {
              chartId: 'chart-a',
              name: 'Uno',
              updatedAt: '2026-01-01',
              orgTree: { id: 'root', title: 'ROOT', style: 'primary', type: 'line', children: [] },
              docMeta: {},
            },
            {
              chartId: 'chart-a',
              name: 'Duplicado',
              updatedAt: '2026-01-01',
              orgTree: { id: 'root', title: 'ROOT', style: 'primary', type: 'line', children: [] },
              docMeta: {},
            },
          ],
        },
        'invalida',
        {
          companyId: 'empresa-a',
          name: 'B',
          taxId: '',
          defaultLogoText: 'B',
          defaultLogoImage: '',
          theme: { primaryColor: '#112233', highlightColor: '#223344', softColor: '#334455' },
          charts: [
            {
              chartId: 'chart-b',
              name: 'Dos',
              updatedAt: '2026-01-01',
              orgTree: { id: 'root', title: 'ROOT', style: 'primary', type: 'line', children: [] },
              docMeta: {},
            },
          ],
        },
      ],
    };
    const normalized = normalizeWorkspaceV2(raw);
    expect(normalized).not.toBeNull();
    expect(normalized?.companies).toHaveLength(2);
    const ids = normalized!.companies.flatMap((company) => company.charts.map((chart) => chart.chartId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(normalized?.activeCompanyId).toBe('empresa-a');

    expect(
      normalizeWorkspaceV2({
        schemaVersion: 2,
        companies: [
          {
            companyId: 'empresa',
            name: 'X',
            taxId: '',
            defaultLogoText: 'X',
            defaultLogoImage: '',
            theme: { primaryColor: '#112233', highlightColor: '#223344', softColor: '#334455' },
            charts: [],
          },
        ],
      }),
    ).toBeNull();

    expect(parseImportedPayload('{"orgTree":{"id":"suelto","title":"CARGO"}}')?.kind).toBe('chart-v1');
    expect(parseImportedPayload('{"id":"suelto","title":"CARGO"}')?.kind).toBe('chart-v1');
  });
});
