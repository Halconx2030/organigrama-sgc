import { DEFAULT_COMPANY_THEME, DEFAULT_META } from './defaults.ts';
import type {
  CompanyTheme,
  DocumentMeta,
  NodePosition,
  NodeStyle,
  OrgNode,
  RelationType,
  VersionEntry,
} from './types.ts';

const VALID_STYLES: ReadonlySet<string> = new Set(['primary', 'highlight', 'soft']);
const VALID_TYPES: ReadonlySet<string> = new Set(['line', 'staff']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Realiza una copia profunda segura de objetos serializables JSON.
 */
export function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickText(primary: unknown, legacy: unknown, fallback: string): string {
  if (typeof primary === 'string') return primary;
  if (typeof legacy === 'string') return legacy;
  return fallback;
}

function normalizeVersionEntry(raw: unknown): VersionEntry | null {
  if (!isRecord(raw)) return null;
  return {
    ver: typeof raw['ver'] === 'string' || typeof raw['ver'] === 'number' ? String(raw['ver']) : '',
    desc: typeof raw['desc'] === 'string' ? raw['desc'] : '',
    resp: typeof raw['resp'] === 'string' ? raw['resp'] : '',
    date: typeof raw['date'] === 'string' ? raw['date'] : '',
  };
}

/**
 * Normaliza los metadatos SGC aceptando claves nuevas y legadas para retrocompatibilidad.
 */
export function normalizeMeta(raw: unknown): DocumentMeta {
  if (!isRecord(raw)) {
    return cloneDeep(DEFAULT_META);
  }

  const rawVersions = raw['versions'];
  const versions = Array.isArray(rawVersions)
    ? rawVersions.map(normalizeVersionEntry).filter((v): v is VersionEntry => v !== null)
    : cloneDeep(DEFAULT_META.versions);

  const rawLogoImage = raw['logoImage'];
  const safeLogoImage =
    typeof rawLogoImage === 'string' && rawLogoImage.startsWith('data:image/') ? rawLogoImage : '';

  return {
    logo: pickText(raw['logo'], null, DEFAULT_META.logo),
    logoImage: safeLogoImage,
    version: pickText(raw['version'], null, DEFAULT_META.version),
    date: pickText(raw['date'], null, DEFAULT_META.date),
    preparedBy: pickText(raw['preparedBy'], raw['elaborado'], DEFAULT_META.preparedBy),
    preparedRole: pickText(raw['preparedRole'], raw['cargoElab'], DEFAULT_META.preparedRole),
    reviewedBy: pickText(raw['reviewedBy'], raw['revisado'], DEFAULT_META.reviewedBy),
    reviewedRole: pickText(raw['reviewedRole'], raw['cargoRev'], DEFAULT_META.reviewedRole),
    approvedBy: pickText(raw['approvedBy'], raw['aprobado'], DEFAULT_META.approvedBy),
    approvedRole: pickText(raw['approvedRole'], raw['cargoApr'], DEFAULT_META.approvedRole),
    versions,
  };
}

function resolveNodeId(rawId: unknown, seenIds: Set<string>): string {
  let safeId = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : `node-${seenIds.size + 1}`;
  while (seenIds.has(safeId)) {
    safeId = `${safeId}-${seenIds.size + 1}`;
  }
  seenIds.add(safeId);
  return safeId;
}

function resolveNodeType(rawType: unknown, isRoot: boolean): RelationType {
  if (isRoot) return 'line';
  if (typeof rawType === 'string' && VALID_TYPES.has(rawType)) {
    return rawType as RelationType;
  }
  return 'line';
}

function resolveNodeStyle(rawStyle: unknown): NodeStyle {
  if (typeof rawStyle === 'string' && VALID_STYLES.has(rawStyle)) {
    return rawStyle as NodeStyle;
  }
  return 'primary';
}

function resolveHolder(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().slice(0, 120);
  return clean || undefined;
}

function resolveNonNegativeInt(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || !Number.isInteger(raw) || raw < 0) {
    return undefined;
  }
  return raw;
}

function resolvePosition(raw: unknown): NodePosition | undefined {
  if (!isRecord(raw)) return undefined;
  const { x, y } = raw;
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    return undefined;
  }
  return { x, y };
}

function sanitizeNode(raw: unknown, isRoot: boolean, seenIds: Set<string>): OrgNode | null {
  if (!isRecord(raw)) return null;

  const safeId = resolveNodeId(raw['id'], seenIds);
  const safeType = resolveNodeType(raw['type'], isRoot);
  const safeStyle = resolveNodeStyle(raw['style']);
  const rawTitle = typeof raw['title'] === 'string' ? raw['title'].trim() : '';
  const safeTitle = rawTitle || 'SIN NOMBRE';

  const holder = resolveHolder(raw['holder']);
  const position = resolvePosition(raw['position']);
  const positions = resolveNonNegativeInt(raw['positions']);
  const rawVacancies = resolveNonNegativeInt(raw['vacancies']);
  const vacancies =
    positions === undefined || rawVacancies === undefined
      ? undefined
      : Math.min(rawVacancies, positions);

  // Los nodos staff son hojas de apoyo y no admiten sub-áreas dependientes
  const rawChildren = Array.isArray(raw['children']) ? raw['children'] : [];
  const safeChildren =
    safeType === 'staff'
      ? []
      : rawChildren
          .map((child) => sanitizeNode(child, false, seenIds))
          .filter((child): child is OrgNode => child !== null);

  return {
    id: safeId,
    title: safeTitle,
    style: safeStyle,
    type: safeType,
    ...(holder !== undefined ? { holder } : {}),
    ...(positions !== undefined ? { positions } : {}),
    ...(vacancies !== undefined ? { vacancies } : {}),
    ...(position !== undefined ? { position } : {}),
    children: safeChildren,
  };
}

/**
 * Valida y sanea recursivamente un árbol importado garantizando IDs únicos y reglas staff.
 */
export function normalizeTree(raw: unknown): OrgNode | null {
  if (!isRecord(raw) || typeof raw['title'] !== 'string') {
    return null;
  }
  return sanitizeNode(raw, true, new Set<string>());
}

/**
 * Valida si una cadena representa un color hexadecimal #RRGGBB.
 */
export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value);
}

/**
 * Normaliza la paleta de colores de una empresa aplicando valores por defecto seguros.
 */
export function normalizeTheme(raw: unknown): CompanyTheme {
  if (!isRecord(raw)) {
    return { ...DEFAULT_COMPANY_THEME };
  }
  return {
    primaryColor: isValidHexColor(raw['primaryColor'])
      ? raw['primaryColor']
      : DEFAULT_COMPANY_THEME.primaryColor,
    highlightColor: isValidHexColor(raw['highlightColor'])
      ? raw['highlightColor']
      : DEFAULT_COMPANY_THEME.highlightColor,
    softColor: isValidHexColor(raw['softColor'])
      ? raw['softColor']
      : DEFAULT_COMPANY_THEME.softColor,
  };
}
