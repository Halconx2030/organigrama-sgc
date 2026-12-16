import type { OrgNode } from '../domain/index.ts';

export interface StoragePreferences {
  readonly onboardingDismissed: boolean;
}

export interface PreferencesStorage {
  loadPreferences(): Promise<StoragePreferences>;
  savePreferences(preferences: StoragePreferences): Promise<void>;
}

/**
 * Controlador de la tarjeta de primeros pasos descartable (persistida en IndexedDB).
 */
export class OnboardingController {
  public constructor(private readonly storage: PreferencesStorage) {}

  public bindEvents(): void {
    document.getElementById('btnDismissOnboarding')?.addEventListener('click', () => {
      void this.dismiss();
    });
  }

  public async initialize(): Promise<void> {
    let dismissed = false;
    try {
      const preferences = await this.storage.loadPreferences();
      dismissed = preferences.onboardingDismissed === true;
    } catch {
      dismissed = false;
    }
    const card = document.getElementById('onboardingCard');
    if (!card) return;
    card.classList.toggle('hidden', dismissed);
  }

  public async dismiss(): Promise<void> {
    const card = document.getElementById('onboardingCard');
    card?.classList.add('hidden');
    try {
      await this.storage.savePreferences({ onboardingDismissed: true });
    } catch {
      // La preferencia es opcional: no debe bloquear la edición si falla el guardado.
    }
  }
}

/**
 * Muestra la sugerencia de estado vacío cuando el organigrama activo no tiene hijos.
 */
export function renderEmptyStateHint(orgTree: OrgNode): void {
  const hint = document.getElementById('emptyStateHint');
  if (!hint) return;
  hint.classList.toggle('hidden', orgTree.children.length > 0);
}
