import { describe, expect, it } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import {
  createChart,
  createCompany,
  createDefaultWorkspace,
  deleteChart,
  deleteCompany,
  duplicateChart,
  getActiveChart,
  getActiveCompany,
  migrateV1ToWorkspace,
  renameChart,
  switchChart,
  switchCompany,
  updateCompany,
} from '../../src/domain/index.ts';

describe('domain/company-ops', () => {
  it('crea, actualiza, cambia y elimina empresas manteniendo aislamiento', () => {
    const ws0 = createDefaultWorkspace();
    expect(ws0.companies).toHaveLength(1);

    const ws1 = createCompany(ws0, {
      name: 'Industrias Andinas S.A.',
      taxId: '76.123.456-7',
      theme: { primaryColor: '#fde68a', highlightColor: '#f59e0b', softColor: '#fef3c7' },
    });
    expect(ws1.companies).toHaveLength(2);
    expect(getActiveCompany(ws1).name).toBe('Industrias Andinas S.A.');

    const ws2 = updateCompany(ws1, ws1.activeCompanyId, { name: 'Andinas Corp' });
    expect(getActiveCompany(ws2).name).toBe('Andinas Corp');

    const wsSwitched = switchCompany(ws2, ws0.activeCompanyId);
    expect(wsSwitched.activeCompanyId).toBe(ws0.activeCompanyId);

    const deleted = deleteCompany(wsSwitched, ws1.activeCompanyId);
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.workspace.companies).toHaveLength(1);

    const cannotDeleteLast = deleteCompany(deleted.workspace, deleted.workspace.activeCompanyId);
    expect(cannotDeleteLast.ok).toBe(false);
  });

  it('gestiona múltiples organigramas dentro de una misma empresa', () => {
    const ws0 = createDefaultWorkspace();
    const ws1 = createChart(ws0, 'Organigrama Planta Norte');
    expect(getActiveCompany(ws1).charts).toHaveLength(2);
    expect(getActiveChart(ws1).name).toBe('Organigrama Planta Norte');

    const wsDup = duplicateChart(ws1, ws1.activeChartId);
    expect(getActiveCompany(wsDup).charts).toHaveLength(3);
    expect(getActiveChart(wsDup).name).toContain('(Copia)');

    const wsRenamed = renameChart(wsDup, wsDup.activeChartId, 'Planta Sur');
    expect(getActiveChart(wsRenamed).name).toBe('Planta Sur');

    const firstId = getActiveCompany(wsRenamed).charts[0]!.chartId;
    const wsSwitched = switchChart(wsRenamed, firstId);
    expect(wsSwitched.activeChartId).toBe(firstId);

    const del1 = deleteChart(wsSwitched, firstId);
    expect(del1.ok).toBe(true);
  });

  it('migra documentos v1 legados a MultiCompanyWorkspace v2', () => {
    const migrated = migrateV1ToWorkspace(goldenTrees.legacyV1Doc);
    expect(migrated).not.toBeNull();
    expect(migrated?.schemaVersion).toBe(2);
    expect(getActiveCompany(migrated!).name).toBe('Empresa Legada S.A.');
    expect(getActiveChart(migrated!).docMeta.preparedBy).toBe('Juan Pérez');
  });
});
