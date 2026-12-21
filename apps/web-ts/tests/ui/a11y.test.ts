import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import {
  CompanySwitcherController,
  ConfirmModalController,
  InspectorController,
  MetaModalController,
  OnboardingController,
  SearchBoxController,
  ShortcutsModalController,
  ZoomController,
  renderA4Sheet,
  renderSaveStatus,
  setupSvgInteractions,
  setupToolbarMenus,
} from '../../src/ui/index.ts';

interface A11yHarness {
  readonly confirmModal: ConfirmModalController;
  readonly metaModal: MetaModalController;
  readonly switcher: CompanySwitcherController;
  readonly cleanup: () => void;
}

function setupHarness(): A11yHarness {
  const store = new WorkspaceStore(createDefaultWorkspace());
  const confirmModal = new ConfirmModalController();
  const zoom = new ZoomController();
  const inspector = new InspectorController(store, confirmModal);
  const metaModal = new MetaModalController(store);
  const switcher = new CompanySwitcherController(store, confirmModal);
  const searchBox = new SearchBoxController(store);
  const onboarding = new OnboardingController({
    loadPreferences: () => Promise.resolve({ onboardingDismissed: false }),
    savePreferences: () => Promise.resolve(),
  });

  confirmModal.bindEvents();
  zoom.bindEvents();
  inspector.bindEvents();
  metaModal.bindEvents();
  switcher.bindEvents();
  searchBox.bindEvents();
  onboarding.bindEvents();
  const cleanupMenus = setupToolbarMenus();
  setupSvgInteractions(store);

  const snapshot = store.getSnapshot();
  renderA4Sheet(
    snapshot.activeChart.orgTree,
    snapshot.activeChart.docMeta,
    snapshot.selectedNodeId,
    snapshot.activeCompany.theme,
  );
  inspector.render(snapshot);
  switcher.render(snapshot);
  renderSaveStatus(snapshot.saveStatus);

  return {
    confirmModal,
    metaModal,
    switcher,
    cleanup: () => {
      cleanupMenus();
      searchBox.destroy();
    },
  };
}

async function getSeriousViolations(context: Element = document.documentElement) {
  const results = await axe.run(context, {
    rules: {
      // jsdom no implementa layout ni canvas (getContext lanza "Not implemented");
      // el contraste real se audita en E2E con navegador. El resto de reglas sigue activo.
      'color-contrast': { enabled: false },
    },
  });
  return results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
}

function formatViolations(violations: Awaited<ReturnType<typeof getSeriousViolations>>): string {
  return violations
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.nodes
          .slice(0, 4)
          .map((node) => node.target.join(' '))
          .join(', ')}`,
    )
    .join('\n');
}

describe('accesibilidad axe-core', () => {
  let harness: A11yHarness;

  beforeEach(() => {
    // jsdom no implementa canvas; devolver null evita el aviso ruidoso de getContext
    // sin alterar las reglas de axe (color-contrast ya está deshabilitado).
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    document.documentElement.innerHTML = INDEX_HTML;
    document.documentElement.lang = 'es';
    harness = setupHarness();
  });

  afterEach(() => {
    harness.cleanup();
    vi.restoreAllMocks();
  });

  it('no tiene violaciones graves en la pantalla principal', async () => {
    const violations = await getSeriousViolations();
    expect(formatViolations(violations)).toBe('');
  });

  it('no tiene violaciones graves con el modal de confirmación abierto', async () => {
    harness.confirmModal.open('Eliminar', '¿Confirmar?', () => undefined);
    const violations = await getSeriousViolations();
    expect(formatViolations(violations)).toBe('');
  });

  it('no tiene violaciones graves con el modal SGC abierto', async () => {
    harness.metaModal.open();
    const violations = await getSeriousViolations();
    expect(formatViolations(violations)).toBe('');
  });

  it('no tiene violaciones graves con el modal multi-empresa abierto', async () => {
    harness.switcher.openModal();
    const violations = await getSeriousViolations();
    expect(formatViolations(violations)).toBe('');
  });

  it('no tiene violaciones graves con el modal renombrar abierto', async () => {
    harness.switcher.openRenameModal();
    const violations = await getSeriousViolations();
    expect(formatViolations(violations)).toBe('');
  });

  it('no tiene violaciones graves con el modal de atajos abierto', async () => {
    const shortcuts = new ShortcutsModalController();
    shortcuts.bindEvents();
    shortcuts.open();
    const violations = await getSeriousViolations();
    expect(formatViolations(violations)).toBe('');
    shortcuts.close();
  });
});
