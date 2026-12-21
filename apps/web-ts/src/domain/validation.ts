import type { DocumentMeta, OrgNode } from './types.ts';

export type ValidationSeverity = 'error' | 'warning';

export type ValidationCode =
  | 'EMPTY_TITLE'
  | 'DUPLICATE_TITLE'
  | 'MISSING_HOLDER'
  | 'UNFILLED_VACANCIES'
  | 'MISSING_META_FIELD'
  | 'MISSING_VERSIONS'
  | 'INCOMPLETE_VERSION';

export interface ValidationIssue {
  readonly code: ValidationCode;
  readonly severity: ValidationSeverity;
  readonly message: string;
  readonly nodeId?: string;
  readonly field?: string;
}

export interface ValidationReport {
  readonly issues: readonly ValidationIssue[];
  readonly errorCount: number;
  readonly warningCount: number;
  readonly ok: boolean;
}

type MetaTextField =
  | 'logo'
  | 'version'
  | 'date'
  | 'preparedBy'
  | 'preparedRole'
  | 'reviewedBy'
  | 'reviewedRole'
  | 'approvedBy'
  | 'approvedRole';

const META_FIELDS: readonly (readonly [MetaTextField, string])[] = [
  ['logo', 'Logo'],
  ['version', 'Versión'],
  ['date', 'Fecha'],
  ['preparedBy', 'Elaborado por'],
  ['preparedRole', 'Cargo del elaborador'],
  ['reviewedBy', 'Revisado por'],
  ['reviewedRole', 'Cargo del revisor'],
  ['approvedBy', 'Aprobado por'],
  ['approvedRole', 'Cargo del aprobador'],
];

const SIN_NOMBRE = 'SIN NOMBRE';

function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toUpperCase();
}

function isBlankTitle(node: OrgNode): boolean {
  const normalized = normalizeTitle(node.title);
  return normalized === '' || normalized === SIN_NOMBRE;
}

function countTitles(root: OrgNode): Map<string, number> {
  const counts = new Map<string, number>();
  const visit = (node: OrgNode): void => {
    if (!isBlankTitle(node)) {
      const key = normalizeTitle(node.title);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    for (const child of node.children) visit(child);
  };
  visit(root);
  return counts;
}

function titleIssues(
  node: OrgNode,
  counts: ReadonlyMap<string, number>,
  issues: ValidationIssue[],
): void {
  if (isBlankTitle(node)) {
    issues.push({
      code: 'EMPTY_TITLE',
      severity: 'error',
      message: 'Cargo sin título en el organigrama.',
      nodeId: node.id,
    });
    return;
  }
  const key = normalizeTitle(node.title);
  const count = counts.get(key) ?? 0;
  if (count > 1) {
    issues.push({
      code: 'DUPLICATE_TITLE',
      severity: 'warning',
      message: `Título duplicado: "${key}" (${count} cargos).`,
      nodeId: node.id,
    });
  }
}

function staffingIssues(node: OrgNode, issues: ValidationIssue[]): void {
  const displayTitle = node.title.trim() || SIN_NOMBRE;
  if ((node.positions ?? 0) > 0 && !node.holder?.trim()) {
    issues.push({
      code: 'MISSING_HOLDER',
      severity: 'warning',
      message: `El cargo "${displayTitle}" tiene dotación definida sin titular.`,
      nodeId: node.id,
    });
  }
  const vacancies = node.vacancies ?? 0;
  if (vacancies > 0) {
    const noun = vacancies === 1 ? 'vacante' : 'vacantes';
    issues.push({
      code: 'UNFILLED_VACANCIES',
      severity: 'warning',
      message: `El cargo "${displayTitle}" tiene ${vacancies} ${noun} sin cubrir.`,
      nodeId: node.id,
    });
  }
}

function collectTreeIssues(
  node: OrgNode,
  counts: ReadonlyMap<string, number>,
  issues: ValidationIssue[],
): void {
  titleIssues(node, counts, issues);
  staffingIssues(node, issues);
  for (const child of node.children) collectTreeIssues(child, counts, issues);
}

function effectiveMetaValue(docMeta: DocumentMeta, field: MetaTextField): string {
  if (field === 'logo') return docMeta.logoImage.trim() ? 'ok' : docMeta.logo;
  return docMeta[field];
}

function collectMetaIssues(docMeta: DocumentMeta, issues: ValidationIssue[]): void {
  for (const [field, label] of META_FIELDS) {
    if (effectiveMetaValue(docMeta, field).trim() === '') {
      issues.push({
        code: 'MISSING_META_FIELD',
        severity: 'error',
        message: `El campo "${label}" está vacío.`,
        field,
      });
    }
  }
}

function collectVersionIssues(docMeta: DocumentMeta, issues: ValidationIssue[]): void {
  if (docMeta.versions.length === 0) {
    issues.push({
      code: 'MISSING_VERSIONS',
      severity: 'warning',
      message: 'No hay versiones registradas en el control de cambios.',
      field: 'versions',
    });
    return;
  }
  docMeta.versions.forEach((entry, index) => {
    const values = [entry.ver, entry.desc, entry.resp, entry.date];
    if (values.some((value) => value.trim() === '')) {
      issues.push({
        code: 'INCOMPLETE_VERSION',
        severity: 'warning',
        message: `La fila ${index + 1} del control de cambios está incompleta.`,
        field: 'versions',
      });
    }
  });
}

/**
 * Revisión documental pura y determinista del organigrama y sus metadatos SGC.
 * El orden de los avisos es estable: recorrido pre-order del árbol, campos de
 * metadatos en orden fijo y finally control de cambios.
 */
export function validateChart(orgTree: OrgNode, docMeta: DocumentMeta): ValidationReport {
  const issues: ValidationIssue[] = [];
  const counts = countTitles(orgTree);
  collectTreeIssues(orgTree, counts, issues);
  collectMetaIssues(docMeta, issues);
  collectVersionIssues(docMeta, issues);
  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = issues.length - errorCount;
  return { issues, errorCount, warningCount, ok: issues.length === 0 };
}
