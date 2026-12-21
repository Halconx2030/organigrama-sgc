import {
  findNodeAndParent,
  validateChart,
  type OrgNode,
  type ValidationCode,
  type ValidationIssue,
  type ValidationReport,
} from '../domain/index.ts';
import type { StoreSnapshot, WorkspaceStore } from '../state/index.ts';
import { closeDialog, openDialog, trapDialogFocus } from './dialog-a11y.ts';
import { showToast } from './toast.ts';

const CODE_LABELS: Record<ValidationCode, string> = {
  EMPTY_TITLE: 'Título vacío',
  DUPLICATE_TITLE: 'Título duplicado',
  MISSING_HOLDER: 'Titular pendiente',
  UNFILLED_VACANCIES: 'Vacantes sin cubrir',
  MISSING_META_FIELD: 'Metadato obligatorio',
  MISSING_VERSIONS: 'Sin versiones',
  INCOMPLETE_VERSION: 'Versión incompleta',
};

function plural(count: number, singular: string, pluralLabel: string): string {
  return count === 1 ? `1 ${singular}` : `${count} ${pluralLabel}`;
}

function describeSummary(report: ValidationReport): string {
  if (report.issues.length === 0) {
    return 'Sin observaciones: el organigrama está listo para exportar.';
  }
  const errors = plural(report.errorCount, 'error', 'errores');
  const warnings = plural(report.warningCount, 'advertencia', 'advertencias');
  return `${plural(report.issues.length, 'observación', 'observaciones')}: ${errors} y ${warnings}.`;
}

function contextLabel(issue: ValidationIssue, orgTree: OrgNode): string {
  if (issue.nodeId) {
    const found = findNodeAndParent(issue.nodeId, orgTree);
    const title = found?.node.title.trim() || 'SIN NOMBRE';
    return `Cargo: ${title}`;
  }
  return issue.field === 'versions' ? 'Control de cambios' : 'Datos SGC';
}

function actionLabel(issue: ValidationIssue): string {
  return issue.nodeId ? 'Ir al cargo' : 'Abrir Datos SGC';
}

function createIssueButton(
  issue: ValidationIssue,
  index: number,
  orgTree: OrgNode,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `review-issue review-issue-${issue.severity}`;
  btn.dataset.issueIndex = String(index);
  btn.dataset.code = issue.code;
  if (issue.nodeId) btn.dataset.nodeId = issue.nodeId;
  if (issue.field) btn.dataset.field = issue.field;

  const marker = document.createElement('span');
  marker.className = 'review-issue-marker';
  marker.setAttribute('aria-hidden', 'true');
  marker.textContent = issue.severity === 'error' ? '!' : 'i';

  const body = document.createElement('span');
  body.className = 'review-issue-body';

  const meta = document.createElement('span');
  meta.className = 'review-issue-meta';
  const severityLabel = issue.severity === 'error' ? 'Error' : 'Advertencia';
  meta.textContent = `${severityLabel} · ${CODE_LABELS[issue.code]} · ${contextLabel(issue, orgTree)}`;

  const message = document.createElement('span');
  message.className = 'review-issue-message';
  message.textContent = issue.message;

  const action = document.createElement('span');
  action.className = 'review-issue-action';
  action.textContent = actionLabel(issue);

  body.append(meta, message);
  btn.append(marker, body, action);
  return btn;
}

/**
 * Controlador del panel «Revisar»: avisos documentales en vivo y salto directo
 * al cargo o a los datos SGC que originan cada observación.
 */
export class ReviewModalController {
  private lastReport: ValidationReport | null = null;

  public constructor(private readonly store: WorkspaceStore) {}

  public bindEvents(): void {
    document.getElementById('btnOpenReview')?.addEventListener('click', () => this.open());
    document.getElementById('btnCloseReviewX')?.addEventListener('click', () => this.close());
    document.getElementById('btnReviewClose')?.addEventListener('click', () => this.close());

    const modal = document.getElementById('modal-review');
    modal?.addEventListener('click', (event) => {
      if (event.target === modal) this.close();
    });
    modal?.addEventListener('keydown', (event) => trapDialogFocus(modal, event));

    document.getElementById('reviewIssueList')?.addEventListener('click', (event) => {
      const target = event.target as Element | null;
      const btn = target?.closest<HTMLButtonElement>('button[data-issue-index]');
      if (!btn) return;
      const index = Number(btn.dataset.issueIndex);
      const issue = this.lastReport?.issues[index];
      if (issue) this.activateIssue(issue);
    });
  }

  public isOpen(): boolean {
    const modal = document.getElementById('modal-review');
    return modal !== null && !modal.classList.contains('hidden');
  }

  public render(state: StoreSnapshot = this.store.getSnapshot()): void {
    this.renderIssueList(state);
    this.updateTrigger();
  }

  private updateTrigger(): void {
    const report = this.lastReport;
    const total = report?.issues.length ?? 0;
    const errors = report?.errorCount ?? 0;
    const warnings = report?.warningCount ?? 0;
    const badge = document.getElementById('reviewBadge');
    if (badge) {
      badge.textContent = String(total);
      badge.classList.toggle('hidden', total === 0);
      badge.classList.toggle('is-error', errors > 0);
      badge.classList.toggle('is-warning', errors === 0 && warnings > 0);
    }
    const trigger = document.getElementById('btnOpenReview');
    if (!trigger) return;
    trigger.classList.toggle('has-issues', total > 0);
    const suffix = total === 0 ? 'sin avisos' : plural(total, 'aviso', 'avisos');
    trigger.title = `Revisar organigrama (${suffix})`;
    trigger.setAttribute('aria-label', `Revisar organigrama: ${suffix}`);
  }

  public open(): void {
    const modal = document.getElementById('modal-review');
    if (!modal) return;
    this.renderIssueList(this.store.getSnapshot());
    const firstIssue = modal.querySelector<HTMLElement>('.review-issue');
    openDialog(modal, {
      labelledBy: 'reviewTitle',
      initialFocus: firstIssue ?? document.getElementById('btnReviewClose'),
    });
  }

  public close(): void {
    closeDialog(document.getElementById('modal-review'));
  }

  private renderIssueList(state: StoreSnapshot): void {
    const report = validateChart(state.activeChart.orgTree, state.activeChart.docMeta);
    this.lastReport = report;
    const summary = document.getElementById('reviewSummary');
    if (summary) summary.textContent = describeSummary(report);

    const container = document.getElementById('reviewIssueList');
    if (!container) return;
    container.innerHTML = '';
    if (report.issues.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'review-empty';
      empty.textContent = 'Todo en orden. No se detectaron avisos documentales.';
      container.appendChild(empty);
      return;
    }
    report.issues.forEach((issue, index) => {
      container.appendChild(createIssueButton(issue, index, state.activeChart.orgTree));
    });
  }

  private activateIssue(issue: ValidationIssue): void {
    if (issue.nodeId) {
      this.store.selectNode(issue.nodeId);
      this.close();
      showToast('Cargo seleccionado en el organigrama');
      return;
    }
    this.close();
    document.getElementById('btnOpenMeta')?.click();
  }
}
