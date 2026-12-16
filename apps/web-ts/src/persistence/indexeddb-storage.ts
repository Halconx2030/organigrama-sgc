import { openDB, type IDBPDatabase } from 'idb';
import {
  migrateV1ToWorkspace,
  normalizeMeta,
  normalizeTheme,
  normalizeTree,
  type CompanyProfile,
  type DocumentMeta,
  type MultiCompanyWorkspace,
  type OrgChartEntry,
  type OrgNode,
} from '../domain/index.ts';

const DB_NAME = 'sgc_orgchart_db';
const DB_VERSION = 4;
const STORE_NAME = 'workspaces';
const PREFERENCES_STORE = 'preferences';
const REVISIONS_STORE = 'revisions';
const AUTO_BACKUPS_STORE = 'auto_backups';
export const MAX_CHART_REVISIONS = 30;
export const MAX_AUTO_BACKUPS = 5;
const ACTIVE_KEY = 'active_workspace';
const PREFERENCES_KEY = 'ui_preferences';
const LEGACY_STORAGE_KEY = 'sgc_orgchart_v1';
const FALLBACK_V2_KEY = 'sgc_orgchart_v2_fallback';
const CORRUPT_KEY_PREFIX = 'sgc_orgchart_corrupt_';

export interface LoadWorkspaceResult {
  readonly workspace: MultiCompanyWorkspace | null;
  readonly warning: string | null;
}

export interface WorkspaceStorage {
  loadWorkspace(): Promise<LoadWorkspaceResult>;
  saveWorkspace(workspace: MultiCompanyWorkspace): Promise<string | null>;
}

export interface StoragePreferences {
  readonly onboardingDismissed: boolean;
}

export interface PreferencesStorage {
  loadPreferences(): Promise<StoragePreferences>;
  savePreferences(preferences: StoragePreferences): Promise<void>;
}

export interface StoredChartRevision {
  readonly revisionId: string;
  readonly chartId: string;
  readonly createdAt: string;
  readonly version: string;
  readonly description: string;
  readonly responsible: string;
  readonly revisionDate: string;
  readonly orgTree: OrgNode;
  readonly docMeta: DocumentMeta;
}

export interface RevisionInput {
  readonly chartId: string;
  readonly version: string;
  readonly description: string;
  readonly responsible: string;
  readonly revisionDate: string;
  readonly orgTree: OrgNode;
  readonly docMeta: DocumentMeta;
}

export interface RevisionStorage {
  addRevision(input: RevisionInput): Promise<StoredChartRevision | null>;
  listRevisions(chartId: string): Promise<StoredChartRevision[]>;
}

export interface StoredAutoBackup {
  readonly backupId: string;
  readonly createdAt: string;
  readonly reason: string;
  readonly workspace: MultiCompanyWorkspace;
}

export interface BackupStorage {
  saveAutoBackup(reason: string, workspace: MultiCompanyWorkspace): Promise<StoredAutoBackup | null>;
  listAutoBackups(): Promise<StoredAutoBackup[]>;
  getAutoBackup(backupId: string): Promise<StoredAutoBackup | null>;
}

let revisionSequence = 0;
let backupSequence = 0;

function compareAutoBackups(left: StoredAutoBackup, right: StoredAutoBackup): number {
  if (left.createdAt !== right.createdAt) return left.createdAt.localeCompare(right.createdAt);
  return left.backupId.localeCompare(right.backupId);
}

function sanitizeStoredAutoBackup(raw: unknown): StoredAutoBackup | null {
  if (!isRecord(raw)) return null;
  const backupId = typeof raw['backupId'] === 'string' ? raw['backupId'] : '';
  const createdAt = typeof raw['createdAt'] === 'string' ? raw['createdAt'] : '';
  const reason = typeof raw['reason'] === 'string' && raw['reason'].trim() ? raw['reason'] : 'manual';
  const workspace = normalizeWorkspaceV2(raw['workspace']);
  if (!backupId || !createdAt || !workspace) return null;
  return { backupId, createdAt, reason, workspace };
}

function compareRevisions(left: StoredChartRevision, right: StoredChartRevision): number {
  if (left.createdAt !== right.createdAt) return left.createdAt.localeCompare(right.createdAt);
  return left.revisionId.localeCompare(right.revisionId);
}

function sanitizeStoredRevision(raw: unknown): StoredChartRevision | null {
  if (!isRecord(raw)) return null;
  const orgTree = normalizeTree(raw['orgTree']);
  const revisionId = typeof raw['revisionId'] === 'string' ? raw['revisionId'] : '';
  const chartId = typeof raw['chartId'] === 'string' ? raw['chartId'] : '';
  if (!orgTree || !revisionId || !chartId) return null;
  const text = (key: string): string => {
    const value = raw[key];
    return typeof value === 'string' ? value : '';
  };
  return {
    revisionId,
    chartId,
    createdAt: text('createdAt'),
    version: text('version'),
    description: text('description'),
    responsible: text('responsible'),
    revisionDate: text('revisionDate'),
    orgTree,
    docMeta: normalizeMeta(raw['docMeta']),
  };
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

function uniqueId(base: string, seen: Set<string>): string {
  let candidate = base;
  let suffix = 2;
  while (seen.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  seen.add(candidate);
  return candidate;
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

  const companyIds = new Set<string>();
  const chartIds = new Set<string>();
  const normalizedCompanies = companies.map((company) => {
    const companyId = uniqueId(company.companyId, companyIds);
    const charts = company.charts.map((chart) => {
      const chartId = uniqueId(chart.chartId, chartIds);
      return chartId === chart.chartId ? chart : { ...chart, chartId };
    });
    return companyId === company.companyId && charts.every((ch, i) => ch === company.charts[i])
      ? company
      : { ...company, companyId, charts };
  });

  const activeCompanyId =
    typeof raw['activeCompanyId'] === 'string' &&
    normalizedCompanies.some((c) => c.companyId === raw['activeCompanyId'])
      ? raw['activeCompanyId']
      : normalizedCompanies[0]!.companyId;

  const activeCompany =
    normalizedCompanies.find((c) => c.companyId === activeCompanyId) ?? normalizedCompanies[0]!;
  const activeChartId =
    typeof raw['activeChartId'] === 'string' &&
    activeCompany.charts.some((ch) => ch.chartId === raw['activeChartId'])
      ? raw['activeChartId']
      : activeCompany.charts[0]!.chartId;

  return {
    schemaVersion: 2,
    activeCompanyId,
    activeChartId,
    companies: normalizedCompanies,
  };
}

/**
 * Persistencia offline en IndexedDB con migración automática desde localStorage v1.
 */
export class IndexedDbWorkspaceStorage
  implements WorkspaceStorage, PreferencesStorage, RevisionStorage, BackupStorage
{
  private async getDb(): Promise<IDBPDatabase> {
    return openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
        if (!db.objectStoreNames.contains(PREFERENCES_STORE)) {
          db.createObjectStore(PREFERENCES_STORE);
        }
        if (!db.objectStoreNames.contains(REVISIONS_STORE)) {
          db.createObjectStore(REVISIONS_STORE);
        }
        if (!db.objectStoreNames.contains(AUTO_BACKUPS_STORE)) {
          db.createObjectStore(AUTO_BACKUPS_STORE);
        }
      },
    });
  }

  private async readAllAutoBackups(db: IDBPDatabase): Promise<StoredAutoBackup[]> {
    const rows: unknown[] = await db.getAll(AUTO_BACKUPS_STORE);
    return rows
      .map(sanitizeStoredAutoBackup)
      .filter((backup): backup is StoredAutoBackup => backup !== null)
      .sort(compareAutoBackups);
  }

  public async saveAutoBackup(
    reason: string,
    workspace: MultiCompanyWorkspace,
  ): Promise<StoredAutoBackup | null> {
    try {
      const db = await this.getDb();
      const existing = await this.readAllAutoBackups(db);
      const now = Date.now();
      backupSequence += 1;
      const backupId = `backup-${String(now).padStart(13, '0')}-${String(backupSequence).padStart(4, '0')}`;
      const entry: StoredAutoBackup = {
        backupId,
        createdAt: new Date(now).toISOString(),
        reason: reason.trim() || 'manual',
        workspace,
      };
      await db.put(AUTO_BACKUPS_STORE, entry, backupId);
      const all = [...existing, entry];
      const excess = Math.max(0, all.length - MAX_AUTO_BACKUPS);
      for (const old of all.slice(0, excess)) {
        await db.delete(AUTO_BACKUPS_STORE, old.backupId);
      }
      return entry;
    } catch {
      return null;
    }
  }

  public async listAutoBackups(): Promise<StoredAutoBackup[]> {
    try {
      const db = await this.getDb();
      return await this.readAllAutoBackups(db);
    } catch {
      return [];
    }
  }

  public async getAutoBackup(backupId: string): Promise<StoredAutoBackup | null> {
    try {
      const db = await this.getDb();
      const backups = await this.readAllAutoBackups(db);
      return backups.find((backup) => backup.backupId === backupId) ?? null;
    } catch {
      return null;
    }
  }

  private async readAllRevisions(db: IDBPDatabase): Promise<StoredChartRevision[]> {
    const rows: unknown[] = await db.getAll(REVISIONS_STORE);
    return rows
      .map(sanitizeStoredRevision)
      .filter((revision): revision is StoredChartRevision => revision !== null)
      .sort(compareRevisions);
  }

  public async listRevisions(chartId: string): Promise<StoredChartRevision[]> {
    try {
      const db = await this.getDb();
      const revisions = await this.readAllRevisions(db);
      return revisions.filter((revision) => revision.chartId === chartId);
    } catch {
      return [];
    }
  }

  public async addRevision(input: RevisionInput): Promise<StoredChartRevision | null> {
    try {
      const db = await this.getDb();
      const existing = (await this.readAllRevisions(db)).filter(
        (revision) => revision.chartId === input.chartId,
      );
      const latest = existing[existing.length - 1];
      if (
        latest &&
        JSON.stringify({ orgTree: latest.orgTree, docMeta: latest.docMeta }) ===
          JSON.stringify({ orgTree: input.orgTree, docMeta: input.docMeta })
      ) {
        return null;
      }
      const now = Date.now();
      revisionSequence += 1;
      const revisionId = `rev-${String(now).padStart(13, '0')}-${String(revisionSequence).padStart(4, '0')}`;
      const entry: StoredChartRevision = {
        revisionId,
        chartId: input.chartId,
        createdAt: new Date(now).toISOString(),
        version: input.version,
        description: input.description,
        responsible: input.responsible,
        revisionDate: input.revisionDate,
        orgTree: input.orgTree,
        docMeta: input.docMeta,
      };
      await db.put(REVISIONS_STORE, entry, revisionId);
      const allForChart = [...existing, entry];
      const excess = Math.max(0, allForChart.length - MAX_CHART_REVISIONS);
      for (const old of allForChart.slice(0, excess)) {
        await db.delete(REVISIONS_STORE, old.revisionId);
      }
      return entry;
    } catch {
      return null;
    }
  }

  public async loadPreferences(): Promise<StoragePreferences> {
    try {
      const db = await this.getDb();
      const stored: unknown = await db.get(PREFERENCES_STORE, PREFERENCES_KEY);
      return {
        onboardingDismissed: isRecord(stored) && stored['onboardingDismissed'] === true,
      };
    } catch {
      return { onboardingDismissed: false };
    }
  }

  public async savePreferences(preferences: StoragePreferences): Promise<void> {
    try {
      const db = await this.getDb();
      await db.put(
        PREFERENCES_STORE,
        { onboardingDismissed: preferences.onboardingDismissed === true },
        PREFERENCES_KEY,
      );
    } catch {
      // Las preferencias de UI son opcionales; se ignoran fallos de almacenamiento.
    }
  }

  public async loadWorkspace(): Promise<LoadWorkspaceResult> {
    try {
      const db = await this.getDb();
      const stored: unknown = await db.get(STORE_NAME, ACTIVE_KEY);
      if (stored === undefined || stored === null) {
        return this.tryMigrateFromLocalStorage();
      }
      const validV2 = normalizeWorkspaceV2(stored);
      if (validV2) {
        return { workspace: validV2, warning: null };
      }

      // Nunca se descarta en silencio un respaldo dañado: se conserva una copia
      // cruda y se avisa al usuario antes de intentar la migración o la base.
      const preserved = this.preserveCorruptPayload(stored);
      const migrated = await this.tryMigrateFromLocalStorage();
      if (migrated.workspace) {
        return {
          workspace: migrated.workspace,
          warning: `${preserved} Se recuperó el respaldo local anterior.`,
        };
      }
      return {
        workspace: null,
        warning: `${preserved} ${migrated.warning ?? 'Se cargó la estructura base.'}`,
      };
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

  private preserveCorruptPayload(raw: unknown): string {
    const key = `${CORRUPT_KEY_PREFIX}${Date.now()}`;
    try {
      const serialized = typeof raw === 'string' ? raw : JSON.stringify(raw);
      localStorage.setItem(key, serialized);
      return `El espacio guardado estaba dañado; se conservó una copia de seguridad (${key}).`;
    } catch {
      return 'El espacio guardado estaba dañado y no se pudo conservar una copia local.';
    }
  }

  private async tryMigrateFromLocalStorage(): Promise<LoadWorkspaceResult> {
    try {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return { workspace: null, warning: null };
      const parsed: unknown = JSON.parse(legacyRaw);
      const migrated = migrateV1ToWorkspace(parsed);
      if (!migrated) {
        return {
          workspace: null,
          warning: 'El respaldo local v1 no se pudo interpretar; se cargó la estructura base.',
        };
      }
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
    let warning: string | null = null;
    try {
      const rawV2 = localStorage.getItem(FALLBACK_V2_KEY);
      if (rawV2) {
        const parsed: unknown = JSON.parse(rawV2);
        const valid = normalizeWorkspaceV2(parsed);
        if (valid) return { workspace: valid, warning };
        warning = this.preserveCorruptPayload(rawV2);
      }
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return { workspace: null, warning };
      const parsedLegacy: unknown = JSON.parse(legacyRaw);
      const migrated = migrateV1ToWorkspace(parsedLegacy);
      if (!migrated) {
        return {
          workspace: null,
          warning: warning ?? 'El respaldo local no se pudo interpretar; se cargó la estructura base.',
        };
      }
      return { workspace: migrated, warning };
    } catch {
      return {
        workspace: null,
        warning: warning ?? 'Respaldo local dañado; se cargó la estructura base.',
      };
    }
  }
}
