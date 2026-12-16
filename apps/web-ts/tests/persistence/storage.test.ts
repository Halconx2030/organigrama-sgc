import { beforeEach, describe, expect, it, vi } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import { IndexedDbWorkspaceStorage } from '../../src/persistence/index.ts';

function createMemoryLocalStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
}

describe('persistence/storage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryLocalStorage());
  });

  it('guarda y carga vía fallback localStorage cuando IndexedDB no está disponible', async () => {
    const storage = new IndexedDbWorkspaceStorage();
    const ws = createDefaultWorkspace();
    const err = await storage.saveWorkspace(ws);
    expect(err).toBeNull();

    const loaded = await storage.loadWorkspace();
    expect(loaded.workspace?.schemaVersion).toBe(2);
    expect(loaded.workspace?.companies[0]?.name).toBe('Mi Empresa');
  });

  it('migra automáticamente respaldo legado v1 desde localStorage', async () => {
    localStorage.setItem('sgc_orgchart_v1', JSON.stringify(goldenTrees.legacyV1Doc));
    const storage = new IndexedDbWorkspaceStorage();
    const loaded = await storage.loadWorkspace();
    expect(loaded.workspace?.schemaVersion).toBe(2);
    expect(loaded.workspace?.companies[0]?.name).toBe('Empresa Legada S.A.');
  });

  it('conserva una copia del workspace dañado de IndexedDB y advierte al usuario', async () => {
    vi.resetModules();
    vi.doMock('idb', () => ({
      openDB: () =>
        Promise.resolve({
          get: () => Promise.resolve({ schemaVersion: 2, companies: [] }),
          put: () => Promise.resolve(undefined),
        }),
    }));
    const { IndexedDbWorkspaceStorage: StorageWithMock } = await import(
      '../../src/persistence/indexeddb-storage.ts'
    );
    const loaded = await new StorageWithMock().loadWorkspace();
    expect(loaded.workspace).toBeNull();
    expect(loaded.warning).toContain('dañado');
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    expect(keys.some((key) => key?.startsWith('sgc_orgchart_corrupt_'))).toBe(true);
    vi.doUnmock('idb');
    vi.resetModules();
  });
});
