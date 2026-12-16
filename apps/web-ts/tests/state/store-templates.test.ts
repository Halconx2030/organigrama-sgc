import { describe, expect, it } from 'vitest';
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';

describe('state/store plantillas y duplicados', () => {
  it('crea desde plantilla, duplica chart y duplica empresa actualizando selección', () => {
    const store = new WorkspaceStore(createDefaultWorkspace());
    store.createChartFromTemplateEntry('manufactura', 'Planta Manufactura');
    expect(store.getSnapshot().activeCompany.charts).toHaveLength(2);
    expect(store.getSnapshot().activeChart.name).toBe('Planta Manufactura');
    expect(store.getSnapshot().activeChart.orgTree.title).toBe('GERENTE GENERAL');
    expect(store.getSnapshot().canUndo).toBe(false);

    const templateChartId = store.getSnapshot().activeChart.chartId;
    store.createChartFromTemplateEntry('inexistente');
    expect(store.getSnapshot().activeChart.chartId).toBe(templateChartId);

    store.duplicateChartEntry(templateChartId);
    expect(store.getSnapshot().activeCompany.charts).toHaveLength(3);
    expect(store.getSnapshot().activeChart.name).toBe('Copia de Planta Manufactura');

    store.duplicateCompanyProfile(store.getSnapshot().activeCompany.companyId);
    expect(store.getSnapshot().workspace.companies).toHaveLength(2);
    expect(store.getSnapshot().activeCompany.name).toBe('Copia de Mi Empresa');
    expect(store.getSnapshot().activeChart.name).toBe('Organigrama General SGC');
  });
});
