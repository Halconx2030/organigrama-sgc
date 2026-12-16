import { beforeEach, describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import { DEFAULT_COMPANY_THEME, DEFAULT_META, type OrgNode } from '../../src/domain/index.ts';
import {
  OnboardingController,
  renderA4Sheet,
  renderEmptyStateHint,
  type PreferencesStorage,
  type StoragePreferences,
} from '../../src/ui/index.ts';

function createPreferencesStorage(
  initial: StoragePreferences = { onboardingDismissed: false },
  options: { failLoad?: boolean; failSave?: boolean } = {},
): PreferencesStorage & { saved: StoragePreferences[] } {
  const saved: StoragePreferences[] = [];
  return {
    saved,
    loadPreferences: () => {
      if (options.failLoad) return Promise.reject(new Error('fallo lectura'));
      return Promise.resolve(initial);
    },
    savePreferences: (preferences) => {
      if (options.failSave) return Promise.reject(new Error('fallo escritura'));
      saved.push(preferences);
      return Promise.resolve();
    },
  };
}

describe('ui/onboarding', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = INDEX_HTML;
  });

  it('muestra la tarjeta si no está descartada y la oculta al descartarla', async () => {
    const storage = createPreferencesStorage();
    const controller = new OnboardingController(storage);
    controller.bindEvents();
    const card = document.getElementById('onboardingCard') as HTMLElement;

    expect(card.classList.contains('hidden')).toBe(true);
    await controller.initialize();
    expect(card.classList.contains('hidden')).toBe(false);

    document.getElementById('btnDismissOnboarding')?.click();
    expect(card.classList.contains('hidden')).toBe(true);
    await Promise.resolve();
    expect(storage.saved).toEqual([{ onboardingDismissed: true }]);
  });

  it('mantiene oculta la tarjeta si la preferencia persistida ya fue descartada', async () => {
    const storage = createPreferencesStorage({ onboardingDismissed: true });
    const controller = new OnboardingController(storage);
    await controller.initialize();
    expect(document.getElementById('onboardingCard')?.classList.contains('hidden')).toBe(true);
  });

  it('tolera fallos de lectura/escritura y ausencia de la tarjeta', async () => {
    const failingRead = createPreferencesStorage(
      { onboardingDismissed: false },
      { failLoad: true },
    );
    const controller = new OnboardingController(failingRead);
    await expect(controller.initialize()).resolves.toBeUndefined();
    expect(document.getElementById('onboardingCard')?.classList.contains('hidden')).toBe(false);

    const failingSave = new OnboardingController(
      createPreferencesStorage(
        { onboardingDismissed: false },
        { failSave: true },
      ),
    );
    await expect(failingSave.dismiss()).resolves.toBeUndefined();
    expect(document.getElementById('onboardingCard')?.classList.contains('hidden')).toBe(true);

    document.getElementById('onboardingCard')?.remove();
    const missing = new OnboardingController(createPreferencesStorage());
    await expect(missing.initialize()).resolves.toBeUndefined();
    await expect(missing.dismiss()).resolves.toBeUndefined();
  });

  it('muestra la sugerencia de estado vacío solo cuando el organigrama no tiene hijos', () => {
    const hint = document.getElementById('emptyStateHint') as HTMLElement;
    const emptyTree: OrgNode = {
      id: 'root',
      title: 'GERENTE GENERAL',
      style: 'primary',
      type: 'line',
      children: [],
    };
    renderEmptyStateHint(emptyTree);
    expect(hint.classList.contains('hidden')).toBe(false);

    renderEmptyStateHint({
      ...emptyTree,
      children: [{ id: 'child', title: 'ÁREA', style: 'primary', type: 'line', children: [] }],
    });
    expect(hint.classList.contains('hidden')).toBe(true);

    hint.remove();
    expect(() => renderEmptyStateHint(emptyTree)).not.toThrow();
  });

  it('integra indicador de páginas, estado vacío y aviso de páginas múltiples en la hoja A4', () => {
    const indicator = document.getElementById('pageIndicator') as HTMLElement;
    const hint = document.getElementById('emptyStateHint') as HTMLElement;

    renderA4Sheet(goldenTrees.largeTree41 as OrgNode, DEFAULT_META, 'lrg-root', DEFAULT_COMPANY_THEME);
    expect(indicator.textContent).toMatch(/^El organigrama ocupa \d+ páginas A4$/);
    expect(hint.classList.contains('hidden')).toBe(true);

    renderA4Sheet(
      { id: 'solo', title: 'ÚNICO', style: 'primary', type: 'line', children: [] },
      DEFAULT_META,
      'solo',
      DEFAULT_COMPANY_THEME,
    );
    expect(indicator.textContent).toBe('El organigrama ocupa 1 página A4');
    expect(hint.classList.contains('hidden')).toBe(false);
  });

  it('no falla si falta el contenedor de estado vacío', () => {
    document.getElementById('emptyStateHint')?.remove();
    expect(() => renderEmptyStateHint({ id: 'x', title: 'X', style: 'primary', type: 'line', children: [] })).not.toThrow();
  });
});
