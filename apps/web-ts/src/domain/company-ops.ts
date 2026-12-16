import {
  DEFAULT_CHART_ID,
  DEFAULT_COMPANY_ID,
  DEFAULT_COMPANY_THEME,
  DEFAULT_META,
  DEFAULT_ORG_DATA,
} from './defaults.ts';
import type {
  CompanyProfile,
  CompanyTheme,
  DocumentMeta,
  MultiCompanyWorkspace,
  OrgChartEntry,
  OrgNode,
} from './types.ts';
import { cloneTreeWithNewIds } from './clone.ts';
import { getTemplate } from './templates.ts';
import { cloneDeep, normalizeMeta, normalizeTheme, normalizeTree } from './validators.ts';

function nowIso(): string {
  return new Date().toISOString();
}

function generateId(prefix: string): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (randomUuid) return `${prefix}-${randomUuid}`;
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

/**
 * Crea un espacio de trabajo multi-empresa inicial con la estructura SGC de fábrica.
 */
export function createDefaultWorkspace(): MultiCompanyWorkspace {
  return {
    schemaVersion: 2,
    activeCompanyId: DEFAULT_COMPANY_ID,
    activeChartId: DEFAULT_CHART_ID,
    companies: [
      {
        companyId: DEFAULT_COMPANY_ID,
        name: 'Mi Empresa',
        taxId: '',
        defaultLogoText: 'Mi Empresa',
        defaultLogoImage: '',
        theme: { ...DEFAULT_COMPANY_THEME },
        charts: [
          {
            chartId: DEFAULT_CHART_ID,
            name: 'Organigrama General SGC',
            updatedAt: nowIso(),
            orgTree: cloneDeep(DEFAULT_ORG_DATA),
            docMeta: cloneDeep(DEFAULT_META),
          },
        ],
      },
    ],
  };
}

/**
 * Obtiene la empresa activa o la primera disponible como respaldo seguro.
 */
export function getActiveCompany(workspace: MultiCompanyWorkspace): CompanyProfile {
  const found = workspace.companies.find((c) => c.companyId === workspace.activeCompanyId);
  const first = workspace.companies[0];
  if (!found && !first) {
    throw new Error('El workspace no contiene ninguna empresa.');
  }
  return found ?? first!;
}

/**
 * Obtiene el organigrama activo dentro de la empresa seleccionada.
 */
export function getActiveChart(workspace: MultiCompanyWorkspace): OrgChartEntry {
  const company = getActiveCompany(workspace);
  const found = company.charts.find((ch) => ch.chartId === workspace.activeChartId);
  const first = company.charts[0];
  if (!found && !first) {
    throw new Error(`La empresa "${company.name}" no contiene organigramas.`);
  }
  return found ?? first!;
}

export interface CreateCompanyInput {
  readonly name: string;
  readonly taxId?: string;
  readonly defaultLogoText?: string;
  readonly defaultLogoImage?: string;
  readonly theme?: CompanyTheme;
}

/**
 * Crea una nueva empresa aislada con su propio organigrama inicial y la activa.
 */
export function createCompany(
  workspace: MultiCompanyWorkspace,
  input: CreateCompanyInput,
): MultiCompanyWorkspace {
  const companyId = generateId('company');
  const chartId = generateId('chart');
  const safeName = input.name.trim() || 'Nueva Empresa';
  const safeLogoText = (input.defaultLogoText ?? safeName).trim() || safeName;
  const safeLogoImage =
    input.defaultLogoImage && input.defaultLogoImage.startsWith('data:image/')
      ? input.defaultLogoImage
      : '';

  const initialMeta: DocumentMeta = {
    ...cloneDeep(DEFAULT_META),
    logo: safeLogoText,
    logoImage: safeLogoImage,
  };

  const newCompany: CompanyProfile = {
    companyId,
    name: safeName,
    taxId: input.taxId?.trim() ?? '',
    defaultLogoText: safeLogoText,
    defaultLogoImage: safeLogoImage,
    theme: normalizeTheme(input.theme),
    charts: [
      {
        chartId,
        name: 'Organigrama General SGC',
        updatedAt: nowIso(),
        orgTree: cloneDeep(DEFAULT_ORG_DATA),
        docMeta: initialMeta,
      },
    ],
  };

  return {
    ...workspace,
    activeCompanyId: companyId,
    activeChartId: chartId,
    companies: [...workspace.companies, newCompany],
  };
}

export interface UpdateCompanyInput {
  readonly name?: string;
  readonly taxId?: string;
  readonly defaultLogoText?: string;
  readonly defaultLogoImage?: string;
  readonly theme?: CompanyTheme;
}

/**
 * Actualiza los datos corporativos y paleta SGC de una empresa existente.
 */
export function updateCompany(
  workspace: MultiCompanyWorkspace,
  companyId: string,
  patch: UpdateCompanyInput,
): MultiCompanyWorkspace {
  const companies = workspace.companies.map((company) => {
    if (company.companyId !== companyId) return company;
    return {
      ...company,
      name: patch.name !== undefined ? patch.name.trim() || company.name : company.name,
      taxId: patch.taxId !== undefined ? patch.taxId.trim() : company.taxId,
      defaultLogoText:
        patch.defaultLogoText !== undefined
          ? patch.defaultLogoText.trim() || company.defaultLogoText
          : company.defaultLogoText,
      defaultLogoImage:
        patch.defaultLogoImage !== undefined ? patch.defaultLogoImage : company.defaultLogoImage,
      theme: patch.theme !== undefined ? normalizeTheme(patch.theme) : company.theme,
    };
  });
  return { ...workspace, companies };
}

/**
 * Elimina una empresa siempre que quede al menos otra en el workspace.
 */
export function deleteCompany(
  workspace: MultiCompanyWorkspace,
  companyId: string,
): { readonly ok: true; readonly workspace: MultiCompanyWorkspace } | { readonly ok: false; readonly reason: string } {
  if (workspace.companies.length <= 1) {
    return { ok: false, reason: 'Debe existir al menos una empresa en el espacio de trabajo.' };
  }
  const remaining = workspace.companies.filter((c) => c.companyId !== companyId);
  if (remaining.length === workspace.companies.length) {
    return { ok: false, reason: 'Empresa no encontrada.' };
  }
  const nextActiveCompany =
    workspace.activeCompanyId === companyId ? remaining[0]! : getActiveCompany({ ...workspace, companies: remaining });
  const nextActiveChart =
    workspace.activeCompanyId === companyId
      ? nextActiveCompany.charts[0]!
      : getActiveChart({ ...workspace, companies: remaining });

  return {
    ok: true,
    workspace: {
      ...workspace,
      activeCompanyId: nextActiveCompany.companyId,
      activeChartId: nextActiveChart.chartId,
      companies: remaining,
    },
  };
}

/**
 * Cambia la empresa activa y selecciona su primer organigrama.
 */
export function switchCompany(
  workspace: MultiCompanyWorkspace,
  companyId: string,
): MultiCompanyWorkspace {
  const target = workspace.companies.find((c) => c.companyId === companyId);
  if (!target || target.charts.length === 0) return workspace;
  return {
    ...workspace,
    activeCompanyId: target.companyId,
    activeChartId: target.charts[0]!.chartId,
  };
}

/**
 * Cambia el organigrama activo dentro de la empresa actual.
 */
export function switchChart(
  workspace: MultiCompanyWorkspace,
  chartId: string,
): MultiCompanyWorkspace {
  const company = getActiveCompany(workspace);
  const exists = company.charts.some((ch) => ch.chartId === chartId);
  if (!exists) return workspace;
  return { ...workspace, activeChartId: chartId };
}

/**
 * Crea un nuevo organigrama dentro de la empresa activa y lo selecciona.
 */
export function createChart(
  workspace: MultiCompanyWorkspace,
  name: string,
  baseTree?: OrgNode,
  baseMeta?: DocumentMeta,
): MultiCompanyWorkspace {
  const company = getActiveCompany(workspace);
  const chartId = generateId('chart');
  const safeName = name.trim() || `Organigrama ${company.charts.length + 1}`;
  const newChart: OrgChartEntry = {
    chartId,
    name: safeName,
    updatedAt: nowIso(),
    orgTree: baseTree ? cloneDeep(baseTree) : cloneDeep(DEFAULT_ORG_DATA),
    docMeta: baseMeta
      ? cloneDeep(baseMeta)
      : {
          ...cloneDeep(DEFAULT_META),
          logo: company.defaultLogoText,
          logoImage: company.defaultLogoImage ?? '',
        },
  };

  const companies = workspace.companies.map((c) =>
    c.companyId === company.companyId ? { ...c, charts: [...c.charts, newChart] } : c,
  );
  return { ...workspace, activeChartId: chartId, companies };
}

/**
 * Duplica un organigrama existente dentro de la empresa activa.
 */
export function duplicateChart(
  workspace: MultiCompanyWorkspace,
  chartId: string,
): MultiCompanyWorkspace {
  const company = getActiveCompany(workspace);
  const source = company.charts.find((ch) => ch.chartId === chartId);
  if (!source) return workspace;
  return createChart(
    workspace,
    `Copia de ${source.name}`,
    cloneTreeWithNewIds(source.orgTree),
    cloneDeep(source.docMeta),
  );
}

/**
 * Crea un organigrama en la empresa activa a partir de una plantilla de industria.
 */
export function createChartFromTemplate(
  workspace: MultiCompanyWorkspace,
  templateId: string,
  name?: string,
): MultiCompanyWorkspace {
  const template = getTemplate(templateId);
  if (!template) return workspace;
  const safeName = (name ?? '').trim() || template.name;
  return createChart(
    workspace,
    safeName,
    cloneTreeWithNewIds(template.orgTree),
    cloneDeep(template.docMeta),
  );
}

/**
 * Duplica una empresa con sus organigramas y árboles con IDs completamente nuevos.
 */
export function duplicateCompany(
  workspace: MultiCompanyWorkspace,
  companyId: string,
): MultiCompanyWorkspace {
  const source = workspace.companies.find((company) => company.companyId === companyId);
  if (!source) return workspace;
  const charts: OrgChartEntry[] = source.charts.map((chart) => ({
    ...chart,
    chartId: generateId('chart'),
    updatedAt: nowIso(),
    orgTree: cloneTreeWithNewIds(chart.orgTree),
    docMeta: cloneDeep(chart.docMeta),
  }));
  const newCompany: CompanyProfile = {
    ...source,
    companyId: generateId('company'),
    name: `Copia de ${source.name}`,
    theme: cloneDeep(source.theme),
    charts,
  };
  return {
    ...workspace,
    activeCompanyId: newCompany.companyId,
    activeChartId: charts[0]!.chartId,
    companies: [...workspace.companies, newCompany],
  };
}

/**
 * Renombra un organigrama de la empresa activa.
 */
export function renameChart(
  workspace: MultiCompanyWorkspace,
  chartId: string,
  newName: string,
): MultiCompanyWorkspace {
  const safeName = newName.trim();
  if (!safeName) return workspace;
  const companies = workspace.companies.map((company) => {
    if (company.companyId !== workspace.activeCompanyId) return company;
    return {
      ...company,
      charts: company.charts.map((ch) =>
        ch.chartId === chartId ? { ...ch, name: safeName, updatedAt: nowIso() } : ch,
      ),
    };
  });
  return { ...workspace, companies };
}

/**
 * Elimina un organigrama de la empresa activa siempre que exista al menos otro.
 */
export function deleteChart(
  workspace: MultiCompanyWorkspace,
  chartId: string,
): { readonly ok: true; readonly workspace: MultiCompanyWorkspace } | { readonly ok: false; readonly reason: string } {
  const company = getActiveCompany(workspace);
  if (company.charts.length <= 1) {
    return { ok: false, reason: 'Cada empresa debe mantener al menos un organigrama.' };
  }
  const remainingCharts = company.charts.filter((ch) => ch.chartId !== chartId);
  if (remainingCharts.length === company.charts.length) {
    return { ok: false, reason: 'Organigrama no encontrado.' };
  }
  const nextChartId =
    workspace.activeChartId === chartId ? remainingCharts[0]!.chartId : workspace.activeChartId;
  const companies = workspace.companies.map((c) =>
    c.companyId === company.companyId ? { ...c, charts: remainingCharts } : c,
  );
  return {
    ok: true,
    workspace: { ...workspace, activeChartId: nextChartId, companies },
  };
}

/**
 * Actualiza el árbol y/o metadatos del organigrama activo.
 */
export function updateActiveChartContent(
  workspace: MultiCompanyWorkspace,
  orgTree: OrgNode,
  docMeta: DocumentMeta,
): MultiCompanyWorkspace {
  const companies = workspace.companies.map((company) => {
    if (company.companyId !== workspace.activeCompanyId) return company;
    return {
      ...company,
      charts: company.charts.map((ch) =>
        ch.chartId === workspace.activeChartId
          ? { ...ch, updatedAt: nowIso(), orgTree: cloneDeep(orgTree), docMeta: cloneDeep(docMeta) }
          : ch,
      ),
    };
  });
  return { ...workspace, companies };
}

/**
 * Migra un documento v1 (o árbol suelto) al formato MultiCompanyWorkspace v2.
 */
export function migrateV1ToWorkspace(rawPayload: unknown): MultiCompanyWorkspace | null {
  if (typeof rawPayload !== 'object' || rawPayload === null) return null;
  const record = rawPayload as Record<string, unknown>;
  const treeCandidate = record['orgTree'] ?? rawPayload;
  const validTree = normalizeTree(treeCandidate);
  if (!validTree) return null;

  const validMeta = normalizeMeta(record['docMeta']);
  const companyName = validMeta.logo.trim() || 'Mi Empresa';

  return {
    schemaVersion: 2,
    activeCompanyId: DEFAULT_COMPANY_ID,
    activeChartId: DEFAULT_CHART_ID,
    companies: [
      {
        companyId: DEFAULT_COMPANY_ID,
        name: companyName,
        taxId: '',
        defaultLogoText: companyName,
        defaultLogoImage: validMeta.logoImage,
        theme: { ...DEFAULT_COMPANY_THEME },
        charts: [
          {
            chartId: DEFAULT_CHART_ID,
            name: 'Organigrama General SGC',
            updatedAt: nowIso(),
            orgTree: validTree,
            docMeta: validMeta,
          },
        ],
      },
    ],
  };
}
