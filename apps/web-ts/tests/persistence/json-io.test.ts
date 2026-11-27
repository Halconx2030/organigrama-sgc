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
    expect(normalizeWorkspaceV2({ schemaVersion: 2, companies: [] })).toBeNull();
  });
});
