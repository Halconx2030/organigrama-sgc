import { describe, expect, it } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import {
  DEFAULT_META,
  DEFAULT_ORG_DATA,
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
  updateActiveChartContent,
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
    expect(getActiveChart(wsDup).name).toBe(`Copia de ${getActiveChart(ws1).name}`);
    expect(getActiveChart(wsDup).orgTree.id).not.toBe(getActiveChart(ws1).orgTree.id);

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

  it('cubre rutas de respaldo, entradas inválidas y aislamiento por empresa', () => {
    const base = createDefaultWorkspace();

    // getActiveCompany/getActiveChart caen al primer elemento o lanzan si no hay datos.
    expect(getActiveCompany({ ...base, activeCompanyId: 'inexistente' }).companyId).toBe(base.activeCompanyId);
    expect(getActiveChart({ ...base, activeChartId: 'inexistente' }).chartId).toBe(base.activeChartId);
    expect(() => getActiveCompany({ ...base, companies: [] })).toThrow(/ninguna empresa/);
    const emptyCharts = { ...base, companies: [{ ...base.companies[0]!, charts: [] }] };
    expect(() => getActiveChart(emptyCharts)).toThrow(/no contiene organigramas/);

    // createCompany normaliza nombre, logo y solo acepta data:image/.
    const created = createCompany(base, {
      name: '   ',
      taxId: ' 123 ',
      defaultLogoText: '  ',
      defaultLogoImage: 'javascript:alert(1)',
      theme: { primaryColor: 'malo', highlightColor: '#112233', softColor: '#445566' },
    });
    const company = getActiveCompany(created);
    expect(company.name).toBe('Nueva Empresa');
    expect(company.taxId).toBe('123');
    expect(company.defaultLogoText).toBe('Nueva Empresa');
    expect(company.defaultLogoImage).toBe('');
    expect(company.theme.primaryColor).not.toBe('malo');

    const withImage = createCompany(base, {
      name: 'Con Logo',
      defaultLogoImage: 'data:image/png;base64,AAA',
    });
    expect(getActiveCompany(withImage).defaultLogoImage).toBe('data:image/png;base64,AAA');

    // updateCompany conserva campos no enviados y rechaza nombres vacíos.
    const updated = updateCompany(created, company.companyId, {
      name: '   ',
      taxId: '',
      defaultLogoText: '',
      defaultLogoImage: 'data:image/png;base64,BBB',
    });
    const updatedCompany = getActiveCompany(updated);
    expect(updatedCompany.name).toBe('Nueva Empresa');
    expect(updatedCompany.taxId).toBe('');
    expect(updatedCompany.defaultLogoText).toBe('Nueva Empresa');
    expect(updatedCompany.defaultLogoImage).toBe('data:image/png;base64,BBB');

    // deleteCompany cubre empresa inexistente y empresa activa no eliminada.
    const other = createCompany(base, { name: 'Otra' });
    expect(deleteCompany(other, 'inexistente')).toEqual({ ok: false, reason: 'Empresa no encontrada.' });
    const deleteInactive = deleteCompany(other, base.activeCompanyId);
    expect(deleteInactive.ok).toBe(true);

    // switchCompany/switchChart ignoran destinos inválidos.
    expect(switchCompany(base, 'inexistente')).toBe(base);
    expect(switchChart(base, 'inexistente')).toBe(base);

    // createChart usa nombre por defecto y acepta árbol/meta base.
    const chartBase = createChart(base, '  ');
    expect(getActiveChart(chartBase).name).toContain('Organigrama');
    const chartWithBase = createChart(base, 'Copia Base', DEFAULT_ORG_DATA, DEFAULT_META);
    expect(getActiveChart(chartWithBase).orgTree).toEqual(DEFAULT_ORG_DATA);

    // duplicateChart/renameChart/deleteChart toleran IDs inválidos.
    expect(duplicateChart(base, 'inexistente')).toBe(base);
    expect(renameChart(base, base.activeChartId, '   ')).toBe(base);
    expect(deleteChart(chartBase, 'inexistente')).toEqual({
      ok: false,
      reason: 'Organigrama no encontrado.',
    });
    expect(deleteChart(base, base.activeChartId)).toEqual({
      ok: false,
      reason: 'Cada empresa debe mantener al menos un organigrama.',
    });

    // updateActiveChartContent no toca empresas u organigramas ajenos.
    const changed = updateActiveChartContent(base, DEFAULT_ORG_DATA, DEFAULT_META);
    expect(getActiveChart(changed).orgTree).toEqual(DEFAULT_ORG_DATA);
    const outside = updateActiveChartContent(
      { ...base, activeCompanyId: 'otra', activeChartId: 'otro' },
      DEFAULT_ORG_DATA,
      DEFAULT_META,
    );
    expect(outside.companies[0]!.charts[0]!.orgTree).toEqual(DEFAULT_ORG_DATA);

    // Migración de payload inválido y de árbol suelto.
    expect(migrateV1ToWorkspace(null)).toBeNull();
    expect(migrateV1ToWorkspace({ orgTree: { id: 'x' } })).toBeNull();
    const loose = migrateV1ToWorkspace({ id: 'suelto', title: 'CARGO SUELTO', style: 'primary', type: 'line', children: [] });
    expect(loose?.companies[0]?.name).toBe('Mi Empresa');
    expect(loose?.companies[0]?.charts[0]?.orgTree.title).toBe('CARGO SUELTO');
  });
});
