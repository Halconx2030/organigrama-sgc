import { beforeEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import validationRaw from '../../../../shared/schemas/validation-fixtures.json';
import {
  DEFAULT_META,
  DEFAULT_ORG_DATA,
  createDefaultWorkspace,
  type DocumentMeta,
  type OrgNode,
} from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import { MetaModalController, ReviewModalController } from '../../src/ui/index.ts';

interface ValidationCase {
  readonly name: string;
  readonly orgTree: OrgNode;
  readonly docMeta: DocumentMeta;
}

const cases = (validationRaw as unknown as { cases: ValidationCase[] }).cases;
function fixture(name: string): ValidationCase {
  const found = cases.find((item) => item.name === name);
  if (!found) throw new Error(`Caso de fixture ausente: ${name}`);
  return found;
}

function requireEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento ausente: #${id}`);
  return el as T;
}

function issueButtons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('.review-issue'));
}

function issueAt(index: number): HTMLButtonElement {
  const issue = issueButtons()[index];
  if (!issue) throw new Error(`Aviso ausente en índice ${index}`);
  return issue;
}

function metaText(issue: HTMLButtonElement): string {
  const meta = issue.querySelector<HTMLElement>('.review-issue-meta');
  return meta ? (meta.textContent ?? '') : '';
}

function actionText(issue: HTMLButtonElement): string {
  const action = issue.querySelector<HTMLElement>('.review-issue-action');
  return action ? (action.textContent ?? '') : '';
}

interface Fixture {
  store: WorkspaceStore;
  metaModal: MetaModalController;
  review: ReviewModalController;
  trigger: HTMLButtonElement;
  badge: HTMLElement;
  modal: HTMLElement;
}

function setup(tree: OrgNode = DEFAULT_ORG_DATA, meta: DocumentMeta = DEFAULT_META): Fixture {
  document.documentElement.innerHTML = INDEX_HTML;
  const store = new WorkspaceStore(createDefaultWorkspace());
  store.replaceActiveChart(tree, meta);
  const metaModal = new MetaModalController(store);
  metaModal.bindEvents();
  const review = new ReviewModalController(store);
  review.bindEvents();
  review.render();
  return {
    store,
    metaModal,
    review,
    trigger: requireEl('btnOpenReview'),
    badge: requireEl('reviewBadge'),
    modal: requireEl('modal-review'),
  };
}

describe('ui/review-modal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.documentElement.innerHTML = '';
  });

  it('muestra el estado limpio, abre el modal, enfoca Cerrar y se cierra de todas las formas', () => {
    const { review, trigger, badge, modal } = setup();
    expect(badge.classList.contains('hidden')).toBe(true);
    expect(badge.textContent).toBe('0');
    expect(trigger.classList.contains('has-issues')).toBe(false);
    expect(trigger.getAttribute('aria-label')).toBe('Revisar organigrama: sin avisos');

    trigger.click();
    expect(review.isOpen()).toBe(true);
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(document.activeElement?.id).toBe('btnReviewClose');
    expect(requireEl('reviewSummary').textContent).toBe(
      'Sin observaciones: el organigrama está listo para exportar.',
    );
    expect(document.querySelector('.review-empty')?.textContent).toBe(
      'Todo en orden. No se detectaron avisos documentales.',
    );
    expect(issueButtons()).toHaveLength(0);

    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    modal.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('btnCloseReviewX');

    // Un clic dentro de la tarjeta no cierra el modal.
    const card = modal.querySelector<HTMLElement>('.modal-card');
    card?.click();
    expect(review.isOpen()).toBe(true);

    requireEl<HTMLButtonElement>('btnCloseReviewX').click();
    expect(review.isOpen()).toBe(false);

    trigger.click();
    requireEl<HTMLButtonElement>('btnReviewClose').click();
    expect(review.isOpen()).toBe(false);

    trigger.click();
    modal.click();
    expect(review.isOpen()).toBe(false);
  });

  it('pinta badge de error, resumen y avisos con severidad y contexto', () => {
    const treeCase = fixture('tree-quality');
    const { trigger, badge } = setup(treeCase.orgTree, treeCase.docMeta);
    expect(badge.classList.contains('hidden')).toBe(false);
    expect(badge.classList.contains('is-error')).toBe(true);
    expect(badge.classList.contains('is-warning')).toBe(false);
    expect(badge.textContent).toBe('5');
    expect(trigger.classList.contains('has-issues')).toBe(true);
    expect(trigger.getAttribute('aria-label')).toBe('Revisar organigrama: 5 avisos');
    expect(trigger.title).toBe('Revisar organigrama (5 avisos)');

    trigger.click();
    expect(requireEl('reviewSummary').textContent).toBe(
      '5 observaciones: 1 error y 4 advertencias.',
    );
    expect(issueButtons()).toHaveLength(5);
    expect(issueAt(0).dataset.code).toBe('EMPTY_TITLE');
    expect(issueAt(0).dataset.nodeId).toBe('root');
    expect(issueAt(0).classList.contains('review-issue-error')).toBe(true);
    expect(metaText(issueAt(0))).toContain('Error · Título vacío · Cargo: SIN NOMBRE');
    expect(issueAt(1).dataset.code).toBe('DUPLICATE_TITLE');
    expect(issueAt(1).classList.contains('review-issue-warning')).toBe(true);
    expect(metaText(issueAt(1))).toContain(
      'Advertencia · Título duplicado · Cargo: Área de Gestión',
    );
    expect(actionText(issueAt(4))).toBe('Ir al cargo');
    expect(document.activeElement).toBe(issueAt(0));
  });

  it('al pulsar un aviso de nodo selecciona el cargo, cierra y muestra aviso', () => {
    const treeCase = fixture('tree-quality');
    const { store, review, trigger } = setup(treeCase.orgTree, treeCase.docMeta);
    trigger.click();
    issueAt(4).click();
    expect(review.isOpen()).toBe(false);
    expect(store.getSnapshot().selectedNodeId).toBe('c');
    expect(requireEl('toastMsg').textContent).toContain(
      'Cargo seleccionado en el organigrama',
    );
  });

  it('pinta avisos de metadatos y un clic sin botón no cierra el modal', () => {
    const metaCase = fixture('meta-quality');
    const { review, trigger } = setup(metaCase.orgTree, metaCase.docMeta);
    trigger.click();
    expect(requireEl('reviewSummary').textContent).toBe(
      '4 observaciones: 3 errores y 1 advertencia.',
    );
    const focused = document.activeElement;
    expect(focused instanceof HTMLElement).toBe(true);
    expect((focused as HTMLElement).dataset.code).toBe('MISSING_META_FIELD');

    requireEl('reviewIssueList').click();
    expect(review.isOpen()).toBe(true);

    expect(issueAt(0).dataset.field).toBe('version');
    expect(metaText(issueAt(0))).toContain(
      'Error · Metadato obligatorio · Datos SGC',
    );
    expect(actionText(issueAt(0))).toBe('Abrir Datos SGC');
    expect(issueAt(3).dataset.field).toBe('versions');
    expect(metaText(issueAt(3))).toContain(
      'Advertencia · Versión incompleta · Control de cambios',
    );
  });

  it('un aviso de metadatos cierra el modal y abre Datos SGC', () => {
    const metaCase = fixture('meta-quality');
    const { review, trigger } = setup(metaCase.orgTree, metaCase.docMeta);
    trigger.click();
    issueAt(0).click();
    expect(review.isOpen()).toBe(false);
    expect(requireEl('modal-meta').classList.contains('hidden')).toBe(false);
  });

  it('pinta badge de solo advertencias y se actualiza al reemplazar el organigrama', () => {
    const { store, review, trigger, badge, modal } = setup(DEFAULT_ORG_DATA, {
      ...DEFAULT_META,
      versions: [],
    });
    expect(badge.textContent).toBe('1');
    expect(badge.classList.contains('is-warning')).toBe(true);
    expect(badge.classList.contains('is-error')).toBe(false);
    expect(trigger.getAttribute('aria-label')).toBe('Revisar organigrama: 1 aviso');
    expect(requireEl('reviewSummary').textContent).toBe(
      '1 observación: 0 errores y 1 advertencia.',
    );

    trigger.click();
    expect(review.isOpen()).toBe(true);
    store.replaceActiveChart(DEFAULT_ORG_DATA, DEFAULT_META);
    review.render();
    expect(review.isOpen()).toBe(true);
    expect(badge.classList.contains('hidden')).toBe(true);
    expect(document.querySelector('.review-empty')).not.toBeNull();
    expect(modal.classList.contains('hidden')).toBe(false);
  });

  it('tolera DOM ausente o incompleto sin lanzar errores', () => {
    document.documentElement.innerHTML = INDEX_HTML;
    for (const id of [
      'modal-review',
      'reviewIssueList',
      'reviewSummary',
      'btnOpenReview',
      'reviewBadge',
      'btnCloseReviewX',
      'btnReviewClose',
    ]) {
      document.getElementById(id)?.remove();
    }
    const store = new WorkspaceStore(createDefaultWorkspace());
    const review = new ReviewModalController(store);
    expect(() => {
      review.bindEvents();
      review.render();
      review.close();
      review.open();
    }).not.toThrow();
    expect(review.isOpen()).toBe(false);

    document.body.innerHTML = '';
    const sparse = new ReviewModalController(store);
    expect(() => {
      sparse.bindEvents();
      sparse.render();
      sparse.open();
      sparse.close();
    }).not.toThrow();
    expect(sparse.isOpen()).toBe(false);
  });
});
