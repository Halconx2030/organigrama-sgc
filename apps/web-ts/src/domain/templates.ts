import manufacturaRaw from '../../../../shared/templates/manufactura.json';
import retailRaw from '../../../../shared/templates/retail.json';
import saludRaw from '../../../../shared/templates/salud.json';
import serviciosRaw from '../../../../shared/templates/servicios.json';
import type { DocumentMeta, OrgNode } from './types.ts';
import { normalizeMeta, normalizeTree } from './validators.ts';

export interface OrgChartTemplate {
  readonly templateId: string;
  readonly name: string;
  readonly description: string;
  readonly orgTree: OrgNode;
  readonly docMeta: DocumentMeta;
}

function parseTemplate(raw: unknown): OrgChartTemplate | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record['templateId'] !== 'string' || typeof record['name'] !== 'string') {
    return null;
  }
  const orgTree = normalizeTree(record['orgTree']);
  if (!orgTree) return null;
  return {
    templateId: record['templateId'],
    name: record['name'],
    description: typeof record['description'] === 'string' ? record['description'] : '',
    orgTree,
    docMeta: normalizeMeta(record['docMeta']),
  };
}

const RAW_TEMPLATES: readonly unknown[] = [manufacturaRaw, saludRaw, retailRaw, serviciosRaw];

/** Plantillas de industria compartidas, saneadas con el contrato de dominio v2. */
export const INDUSTRY_TEMPLATES: readonly OrgChartTemplate[] = RAW_TEMPLATES.map(
  parseTemplate,
).filter((template): template is OrgChartTemplate => template !== null);

export function listTemplates(): readonly OrgChartTemplate[] {
  return INDUSTRY_TEMPLATES;
}

export function getTemplate(templateId: string): OrgChartTemplate | undefined {
  return INDUSTRY_TEMPLATES.find((template) => template.templateId === templateId);
}
