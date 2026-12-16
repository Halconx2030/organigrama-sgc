import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultWorkspace } from '../../src/domain/index.ts';

interface MockBehavior {
  readonly initial?: Record<string, Record<string, unknown>>;
  readonly failGetAll?: boolean;
}

async function loadWithFakeDb(behavior: MockBehavior = {}) {
  vi.resetModules();
  const stores = new Map<string, Map<string, unknown>>();
  for (const [name, entries] of Object.entries(behavior.initial ?? {})) {
    stores.set(name, new Map(Object.entries(entries)));
  }
  const ensureStore = (name: string): Map<string, unknown> => {
    let store = stores.get(name);
    if (!store) {
      store = new Map();
      stores.set(name, store);
    }
    return store;
  };
  const upgradeDb = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: vi.fn((name: string) => ensureStore(name)),
  };
  const db = {
    get: vi.fn((name: string, key: string) => Promise.resolve(ensureStore(name).get(key))),
    put: vi.fn((name: string, value: unknown, key: string) => {
      ensureStore(name).set(key, value);
      return Promise.resolve();
    }),
    getAll: vi.fn((name: string) => {
      if (behavior.failGetAll) return Promise.reject(new Error('getAll falló'));
      return Promise.resolve(Array.from(ensureStore(name).values()));
    }),
    delete: vi.fn((name: string, key: string) => {
      ensureStore(name).delete(key);
      return Promise.resolve();
    }),
  };
  const openDB = vi.fn(
    (_name: string, _version: number, config?: { upgrade?: (database: unknown) => void }) => {
      config?.upgrade?.(upgradeDb);
      return Promise.resolve(db);
    },
  );
  vi.doMock('idb', () => ({ openDB }));
  const mod = await import('../../src/persistence/indexeddb-storage.ts');
  return { mod, stores, db, openDB };
}

function backupRecord(
  backupId: string,
  createdAt: string,
  reason: string,
  workspace: unknown,
): Record<string, unknown> {
  return { backupId, createdAt, reason, workspace };
}

describe('persistence/indexeddb-storage backups', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 0,
    });
  });

  afterEach(() => {
    vi.doUnmock('idb');
    vi.resetModules();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('guarda respaldos con id secuencial, razón y lista ordenada', async () => {
    let now = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => {
      now += 1000;
      return now;
    });
    const { mod, stores } = await loadWithFakeDb();
    const storage = new mod.IndexedDbWorkspaceStorage();
    const workspace = createDefaultWorkspace();
    const entry = await storage.saveAutoBackup('before-reset', workspace);

    expect(entry).not.toBeNull();
    expect(entry?.backupId).toMatch(/^backup-\d{13}-\d{4}$/);
    expect(entry?.reason).toBe('before-reset');
    expect(entry?.workspace).toEqual(workspace);
    expect(stores.get('auto_backups')?.size).toBe(1);

    expect(await storage.getAutoBackup(entry!.backupId)).toEqual(entry);
    expect(await storage.getAutoBackup('inexistente')).toBeNull();
    expect(await storage.listAutoBackups()).toEqual([entry]);
  });

  it('sanea entradas corruptas y ordena por fecha e id', async () => {
    const workspace = createDefaultWorkspace();
    const { mod } = await loadWithFakeDb({
      initial: {
        auto_backups: {
          newer: backupRecord('backup-002', '2026-12-16T11:00:00.000Z', '', workspace),
          older: backupRecord('backup-001', '2026-12-16T10:00:00.000Z', 'before-import', workspace),
          corrupt1: null,
          corrupt2: {},
          corrupt3: { backupId: 'x', createdAt: '2026-01-01', workspace: { malformed: true } },
        },
      },
    });
    const storage = new mod.IndexedDbWorkspaceStorage();
    const backups = await storage.listAutoBackups();
    expect(backups.map((backup) => backup.backupId)).toEqual(['backup-001', 'backup-002']);
    expect(backups[0]?.reason).toBe('before-import');
    expect(backups[1]?.reason).toBe('manual');
  });

  it('rota los respaldos manteniendo solo los últimos cinco', async () => {
    let now = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => {
      now += 1000;
      return now;
    });
    const { mod, db, stores } = await loadWithFakeDb();
    const storage = new mod.IndexedDbWorkspaceStorage();
    const workspace = createDefaultWorkspace();
    const created: string[] = [];
    for (let index = 0; index < 7; index += 1) {
      const entry = await storage.saveAutoBackup(`reason-${index}`, workspace);
      created.push(entry!.backupId);
    }
    const backups = await storage.listAutoBackups();
    expect(backups).toHaveLength(mod.MAX_AUTO_BACKUPS);
    expect(backups.map((backup) => backup.backupId)).toEqual(created.slice(2));
    expect(stores.get('auto_backups')?.size).toBe(mod.MAX_AUTO_BACKUPS);
    expect(db.delete).toHaveBeenCalledWith('auto_backups', created[0]);
    expect(db.delete).toHaveBeenCalledWith('auto_backups', created[1]);
  });

  it('tolera fallos de lectura y escritura devolviendo valores seguros', async () => {
    const { mod } = await loadWithFakeDb({ failGetAll: true });
    const storage = new mod.IndexedDbWorkspaceStorage();
    expect(await storage.listAutoBackups()).toEqual([]);
    expect(await storage.getAutoBackup('backup-001')).toBeNull();
    expect(await storage.saveAutoBackup('before-reset', createDefaultWorkspace())).toBeNull();
  });
});
