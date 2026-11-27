import { openDB, type IDBPDatabase } from 'idb';
import {
  migrateV1ToWorkspace,
  normalizeMeta,
  normalizeTheme,
  normalizeTree,
  type CompanyProfile,
  type MultiCompanyWorkspace,
  type OrgChartEntry,
} from '../domain/index.ts';

const DB_NAME = 'sgc_orgchart_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspaces';
const ACTIVE_KEY = 'active_workspace';
const LEGACY_STORAGE_KEY = 'sgc_orgchart_v1';
const FALLBACK_V2_KEY = 'sgc_orgchart_v2_fallback';

export interface LoadWorkspaceResult {
  readonly workspace: MultiCompanyWorkspace | null;
  readonly warning: string | null;
}

export interface WorkspaceStorage {
  loadWorkspace(): Promise<LoadWorkspaceResult>;
  saveWorkspace(workspace: MultiCompanyWorkspace): Promise<string | null>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeChartEntry(raw: unknown, idx: number): OrgChartEntry | null {
  if (!isRecord(raw)) return null;
  const orgTree = normalizeTree(raw['orgTree']);
  if (!orgTree) return null;
  const chartId =
    typeof raw['chartId'] === 'string' && raw['chartId'].trim()
      ? raw['chartId'].trim()
      : `chart-${idx + 1}`;
  const name =
    typeof raw['name'] === 'string' && raw['name'].trim()
      ? raw['name'].trim()
      : `Organigrama ${idx + 1}`;
  const updatedAt =
    typeof raw['updatedAt'] === 'string' && raw['updatedAt'].trim()
      ? raw['updatedAt']
      : new Date().toISOString();

  return {
    chartId,
    name,
    updatedAt,
    orgTree,
    docMeta: normalizeMeta(raw['docMeta']),
  };
}

function pickNonEmptyString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function sanitizeCompanyProfile(raw: unknown, idx: number): CompanyProfile | null {
  if (!isRecord(raw) || !Array.isArray(raw['charts'])) return null;
  const charts = raw['charts']
    .map((ch, cIdx) => sanitizeChartEntry(ch, cIdx))
    .filter((ch): ch is OrgChartEntry => ch !== null);
  if (charts.length === 0) return null;

  const companyId = pickNonEmptyString(raw['companyId'], `company-${idx + 1}`);
  const name = pickNonEmptyString(raw['name'], `Empresa ${idx + 1}`);
  const defaultLogoText = pickNonEmptyString(raw['defaultLogoText'], name);
  const rawImg = raw['defaultLogoImage'];
  const defaultLogoImage = typeof rawImg === 'string' && rawImg.startsWith('data:image/') ? rawImg : '';

  return {
    companyId,
    name,
    taxId: typeof raw['taxId'] === 'string' ? raw['taxId'] : '',
    defaultLogoText,
    defaultLogoImage,
    theme: normalizeTheme(raw['theme']),
    charts,
  };
}

/**
 * Valida y sanea un objeto MultiCompanyWorkspace v2 leído desde almacenamiento externo.
 */
export function normalizeWorkspaceV2(raw: unknown): MultiCompanyWorkspace | null {
  if (!isRecord(raw) || raw['schemaVersion'] !== 2 || !Array.isArray(raw['companies'])) {
    return null;
  }
  const companies = raw['companies']
    .map((c, idx) => sanitizeCompanyProfile(c, idx))
    .filter((c): c is CompanyProfile => c !== null);
  if (companies.length === 0) return null;

  const activeCompanyId =
    typeof raw['activeCompanyId'] === 'string' &&
    companies.some((c) => c.companyId === raw['activeCompanyId'])
      ? raw['activeCompanyId']
      : companies[0]!.companyId;

  const activeCompany = companies.find((c) => c.companyId === activeCompanyId) ?? companies[0]!;
  const activeChartId =
    typeof raw['activeChartId'] === 'string' &&
    activeCompany.charts.some((ch) => ch.chartId === raw['activeChartId'])
      ? raw['activeChartId']
      : activeCompany.charts[0]!.chartId;

  return {
    schemaVersion: 2,
    activeCompanyId,
    activeChartId,
    companies,
  };
}

/**
 * Persistencia offline en IndexedDB con migración automática desde localStorage v1.
 */
export class IndexedDbWorkspaceStorage implements WorkspaceStorage {
  private async getDb(): Promise<IDBPDatabase> {
    return openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }

  public async loadWorkspace(): Promise<LoadWorkspaceResult> {
    try {
      const db = await this.getDb();
      const stored: unknown = await db.get(STORE_NAME, ACTIVE_KEY);
      const validV2 = normalizeWorkspaceV2(stored);
      if (validV2) {
        return { workspace: validV2, warning: null };
      }
      return this.tryMigrateFromLocalStorage();
    } catch {
      return this.loadFromFallbackLocalStorage();
    }
  }

  public async saveWorkspace(workspace: MultiCompanyWorkspace): Promise<string | null> {
    try {
      const db = await this.getDb();
      await db.put(STORE_NAME, workspace, ACTIVE_KEY);
      return null;
    } catch {
      try {
        localStorage.setItem(FALLBACK_V2_KEY, JSON.stringify(workspace));
        return null;
      } catch {
        return 'No se pudo guardar en el navegador (espacio insuficiente). Usa Guardar JSON.';
      }
    }
  }

  private async tryMigrateFromLocalStorage(): Promise<LoadWorkspaceResult> {
    try {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return { workspace: null, warning: null };
      const parsed: unknown = JSON.parse(legacyRaw);
      const migrated = migrateV1ToWorkspace(parsed);
      if (!migrated) return { workspace: null, warning: null };
      await this.saveWorkspace(migrated);
      return { workspace: migrated, warning: null };
    } catch {
      return {
        workspace: null,
        warning: 'Respaldo local dañado; se cargó la estructura base.',
      };
    }
  }

  private loadFromFallbackLocalStorage(): LoadWorkspaceResult {
    try {
      const rawV2 = localStorage.getItem(FALLBACK_V2_KEY);
      if (rawV2) {
        const parsed: unknown = JSON.parse(rawV2);
        const valid = normalizeWorkspaceV2(parsed);
        if (valid) return { workspace: valid, warning: null };
      }
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return { workspace: null, warning: null };
      const parsedLegacy: unknown = JSON.parse(legacyRaw);
      return { workspace: migrateV1ToWorkspace(parsedLegacy), warning: null };
    } catch {
      return {
        workspace: null,
        warning: 'Respaldo local dañado; se cargó la estructura base.',
      };
    }
  }
}
