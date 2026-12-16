import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_META, createDefaultWorkspace, type MultiCompanyWorkspace } from '../../src/domain/index.ts';
import type { WorkspaceStorage } from '../../src/persistence/index.ts';
import { WorkspaceStore, type SaveStatus } from '../../src/state/index.ts';
import { renderSaveStatus, saveStatusText } from '../../src/ui/index.ts';

class ControlledStorage implements WorkspaceStorage {
  public constructor(private behavior: 'ok' | 'warn' | 'throw' = 'ok') {}

  public loadWorkspace() {
    return Promise.resolve({ workspace: null, warning: null });
  }

  public saveWorkspace(_workspace: MultiCompanyWorkspace): Promise<string | null> {
    if (this.behavior === 'throw') return Promise.reject(new Error('fallo'));
    return Promise.resolve(this.behavior === 'warn' ? 'No se pudo guardar.' : null);
  }
}

describe('state/store saveStatus', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('inicia en saved y transiciona saved → saving → saved tras el debounce', async () => {
    vi.useFakeTimers();
    const store = new WorkspaceStore(createDefaultWorkspace(), new ControlledStorage());
    const statuses: SaveStatus[] = [];
    store.subscribe((state) => statuses.push(state.saveStatus));

    expect(store.getSnapshot().saveStatus).toBe('saved');
    expect(statuses).toEqual(['saved']);

    store.updateMeta({ ...DEFAULT_META, logo: 'Cambio' });
    expect(store.getSnapshot().saveStatus).toBe('saving');
    expect(statuses).toEqual(['saved', 'saving']);

    // Una segunda edición durante el debounce mantiene el estado saving.
    store.updateMeta({ ...DEFAULT_META, logo: 'Cambio 2' });
    expect(store.getSnapshot().saveStatus).toBe('saving');
    expect(statuses).toEqual(['saved', 'saving', 'saving']);

    vi.advanceTimersByTime(250);
    await store.flush();
    expect(store.getSnapshot().saveStatus).toBe('saved');
    expect(statuses[statuses.length - 1]).toBe('saved');
  });

  it('marca error y llama al handler cuando storage devuelve advertencia', async () => {
    const store = new WorkspaceStore(createDefaultWorkspace(), new ControlledStorage('warn'));
    const errors: string[] = [];
    const statuses: SaveStatus[] = [];
    store.setSaveErrorHandler((message) => errors.push(message));
    store.subscribe((state) => statuses.push(state.saveStatus));

    store.updateMeta(DEFAULT_META);
    await store.flush();

    expect(errors).toEqual(['No se pudo guardar.']);
    expect(store.getSnapshot().saveStatus).toBe('error');
    expect(statuses[statuses.length - 1]).toBe('error');
  });

  it('marca error y llama al handler cuando storage rechaza la promesa', async () => {
    const store = new WorkspaceStore(createDefaultWorkspace(), new ControlledStorage('throw'));
    const errors: string[] = [];
    store.setSaveErrorHandler((message) => errors.push(message));

    store.updateMeta(DEFAULT_META);
    await store.flush();

    expect(errors).toEqual(['No se pudo guardar el espacio de trabajo.']);
    expect(store.getSnapshot().saveStatus).toBe('error');
  });

  it('renderiza el texto y atributos accesibles del indicador de guardado', () => {
    expect(saveStatusText('saved')).toBe('Guardado ✓');
    expect(saveStatusText('saving')).toBe('Guardando…');
    expect(saveStatusText('error')).toBe('Error al guardar');

    const element = document.createElement('span');
    renderSaveStatus('saving', element);
    expect(element.textContent).toBe('Guardando…');
    expect(element.getAttribute('role')).toBe('status');
    expect(element.getAttribute('aria-live')).toBe('polite');
    expect(element.dataset.saveStatus).toBe('saving');

    renderSaveStatus('error', element);
    expect(element.textContent).toBe('Error al guardar');
    expect(() => renderSaveStatus('saved', null)).not.toThrow();
  });
});
