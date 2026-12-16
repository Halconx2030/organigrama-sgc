import { describe, expect, it } from 'vitest';
import {
  INDUSTRY_TEMPLATES,
  cloneTreeWithNewIds,
  createChartFromTemplate,
  createDefaultWorkspace,
  duplicateChart,
  duplicateCompany,
  getActiveChart,
  getActiveCompany,
  getTemplate,
  listTemplates,
  type OrgNode,
} from '../../src/domain/index.ts';

function collectIds(node: OrgNode, acc: string[] = []): string[] {
  acc.push(node.id);
  for (const child of node.children) collectIds(child, acc);
  return acc;
}

describe('domain/templates y clonado', () => {
  it('carga las 4 plantillas de industria en orden estable', () => {
    expect(listTemplates()).toHaveLength(4);
    expect(INDUSTRY_TEMPLATES.map((template) => template.templateId)).toEqual([
      'manufactura',
      'salud',
      'retail',
      'servicios',
    ]);
    for (const template of INDUSTRY_TEMPLATES) {
      expect(template.name.length).toBeGreaterThan(0);
      expect(template.description.length).toBeGreaterThan(0);
      expect(template.orgTree.children.length).toBeGreaterThan(0);
      expect(template.docMeta.versions.length).toBeGreaterThan(0);
    }
    expect(getTemplate('manufactura')?.name).toBe('Manufactura');
    expect(getTemplate('inexistente')).toBeUndefined();
  });

  it('clona árboles con IDs únicos preservando campos e independencia', () => {
    const template = getTemplate('manufactura')!;
    const copy = cloneTreeWithNewIds(template.orgTree);
    const originalIds = collectIds(template.orgTree);
    const copiedIds = collectIds(copy);
    expect(copiedIds).toHaveLength(originalIds.length);
    expect(new Set(copiedIds).size).toBe(copiedIds.length);
    expect(copiedIds.some((id) => originalIds.includes(id))).toBe(false);
    expect(copy.title).toBe(template.orgTree.title);
    expect(copy.holder).toBe('María José Muñoz');
    expect(copy.positions).toBe(1);
    expect(copy.children[0]!.title).toBe(template.orgTree.children[0]!.title);
    expect(copy.children[0]!.children[0]!.holder).toBe(
      template.orgTree.children[0]!.children[0]!.holder,
    );

    let counter = 0;
    const colliding = cloneTreeWithNewIds(template.orgTree, () => {
      counter += 1;
      return counter <= 2 ? 'dup' : `n-${counter}`;
    });
    const collidingIds = collectIds(colliding);
    expect(new Set(collidingIds).size).toBe(collidingIds.length);
    expect(collidingIds.filter((id) => id === 'dup')).toHaveLength(1);
  });

  it('crea organigramas desde plantilla y maneja plantillas desconocidas', () => {
    const base = createDefaultWorkspace();
    const created = createChartFromTemplate(base, 'salud', 'Clínica Central');
    expect(getActiveCompany(created).charts).toHaveLength(2);
    expect(getActiveChart(created).name).toBe('Clínica Central');
    expect(getActiveChart(created).orgTree.title).toBe('DIRECTOR MÉDICO');
    expect(getActiveChart(created).orgTree.id).not.toBe('sal-root');

    const defaultName = createChartFromTemplate(base, 'retail');
    expect(getActiveChart(defaultName).name).toBe('Retail');
    expect(createChartFromTemplate(base, 'inexistente')).toBe(base);
  });

  it('duplica organigramas y empresas con copias profundas e IDs nuevos', () => {
    const base = createDefaultWorkspace();
    const duplicatedChart = duplicateChart(base, base.activeChartId);
    const originalChart = getActiveChart(base);
    const copiedChart = getActiveChart(duplicatedChart);
    expect(copiedChart.name).toBe(`Copia de ${originalChart.name}`);
    expect(copiedChart.orgTree.id).not.toBe(originalChart.orgTree.id);
    expect(collectIds(copiedChart.orgTree).some((id) => collectIds(originalChart.orgTree).includes(id))).toBe(
      false,
    );

    const duplicatedCompany = duplicateCompany(base, base.activeCompanyId);
    expect(duplicatedCompany.companies).toHaveLength(2);
    const activeCompany = getActiveCompany(duplicatedCompany);
    expect(activeCompany.name).toBe('Copia de Mi Empresa');
    expect(activeCompany.companyId).not.toBe(base.activeCompanyId);
    expect(activeCompany.charts[0]!.chartId).not.toBe(base.companies[0]!.charts[0]!.chartId);
    expect(activeCompany.charts[0]!.orgTree.id).not.toBe(base.companies[0]!.charts[0]!.orgTree.id);
    expect(duplicatedCompany.activeChartId).toBe(activeCompany.charts[0]!.chartId);
    expect(duplicateCompany(base, 'empresa-inexistente')).toBe(base);
  });
});
