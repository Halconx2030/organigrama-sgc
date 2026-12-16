import {
  findNodeAndParent,
  isDescendant,
  type NodeStyle,
  type OrgNode,
  type RelationType,
} from '../domain/index.ts';
import type { StoreSnapshot, WorkspaceStore } from '../state/index.ts';
import type { ConfirmModalController } from './confirm-modal.ts';
import { showToast } from './toast.ts';

function setDisplay(id: string, visible: boolean): void {
  const el = document.getElementById(id);
  if (el) el.style.display = visible ? 'block' : 'none';
}

type ParsedOptionalInt = number | null | 'invalid';

function parseOptionalInt(raw: string): ParsedOptionalInt {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) return 'invalid';
  return value;
}

function setStaffingError(message: string | null, invalidId: string | null): void {
  const error = document.getElementById('staffingError');
  if (error) {
    error.textContent = message ?? '';
    error.classList.toggle('hidden', message === null);
  }
  for (const id of ['inputHolder', 'inputPositions', 'inputVacancies']) {
    const field = document.getElementById(id);
    if (!field) continue;
    if (id === invalidId) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }
}

function readStaffingInputs(): {
  holder: string;
  positions: ParsedOptionalInt;
  vacancies: ParsedOptionalInt;
} {
  const holder = (document.getElementById('inputHolder') as HTMLInputElement | null)?.value ?? '';
  const positionsRaw =
    (document.getElementById('inputPositions') as HTMLInputElement | null)?.value ?? '';
  const vacanciesRaw =
    (document.getElementById('inputVacancies') as HTMLInputElement | null)?.value ?? '';
  return {
    holder,
    positions: parseOptionalInt(positionsRaw),
    vacancies: parseOptionalInt(vacanciesRaw),
  };
}

function validateStaffingInputs(): string | null {
  const { holder, positions, vacancies } = readStaffingInputs();
  let message: string | null = null;
  let invalidId: string | null = null;
  if (holder.trim().length > 120) {
    message = 'El titular no puede superar 120 caracteres.';
    invalidId = 'inputHolder';
  } else if (positions === 'invalid') {
    message = 'La dotación debe ser un entero mayor o igual a 0.';
    invalidId = 'inputPositions';
  } else if (vacancies === 'invalid') {
    message = 'Las vacantes deben ser un entero mayor o igual a 0.';
    invalidId = 'inputVacancies';
  } else if (vacancies !== null && positions === null) {
    message = 'Las vacantes requieren una dotación definida.';
    invalidId = 'inputVacancies';
  } else if (positions !== null && vacancies !== null && vacancies > positions) {
    message = 'Las vacantes no pueden superar la dotación.';
    invalidId = 'inputVacancies';
  }
  setStaffingError(message, invalidId);
  return message;
}

function bindStaffingEvents(store: WorkspaceStore): void {
  const staffingIds = ['inputHolder', 'inputPositions', 'inputVacancies'] as const;
  for (const id of staffingIds) {
    const input = document.getElementById(id) as HTMLInputElement | null;
    input?.addEventListener('input', () => {
      validateStaffingInputs();
    });
    input?.addEventListener('change', () => {
      if (validateStaffingInputs() !== null) return;
      const { holder, positions, vacancies } = readStaffingInputs();
      const res = store.updateSelectedNode({
        holder: holder.trim() || null,
        positions: positions === 'invalid' ? null : positions,
        vacancies: vacancies === 'invalid' ? null : vacancies,
      });
      if (!res.ok && res.message) showToast(res.message);
    });
  }
}

function setFieldValue(id: string, value: string): void {
  const input = document.getElementById(id) as HTMLInputElement | null;
  if (input && document.activeElement !== input) input.value = value;
}

function renderStaffingInputs(node: OrgNode): void {
  setFieldValue('inputHolder', node.holder ?? '');
  setFieldValue('inputPositions', node.positions === undefined ? '' : String(node.positions));
  setFieldValue('inputVacancies', node.vacancies === undefined ? '' : String(node.vacancies));
  setStaffingError(null, null);
}

function renderBasicInputs(node: OrgNode): void {
  const inputTitle = document.getElementById('inputTitle') as HTMLTextAreaElement | null;
  if (inputTitle && document.activeElement !== inputTitle) {
    inputTitle.value = node.title;
  }
  const inputStyle = document.getElementById('inputStyle') as HTMLSelectElement | null;
  if (inputStyle) inputStyle.value = node.style;
  const inputRelation = document.getElementById('inputRelation') as HTMLSelectElement | null;
  if (inputRelation) inputRelation.value = node.type;
}

function collectEligibleParents(
  select: HTMLSelectElement,
  candidate: OrgNode,
  selectedNode: OrgNode,
  depth: number,
): void {
  if (candidate.type === 'staff') return;
  if (candidate.id === selectedNode.id || isDescendant(selectedNode, candidate.id)) return;

  const opt = document.createElement('option');
  opt.value = candidate.id;
  const indent = depth > 0 ? '— '.repeat(Math.min(depth, 4)) : '';
  opt.textContent = `${indent}${candidate.title}`;
  select.appendChild(opt);

  for (const child of candidate.children) {
    collectEligibleParents(select, child, selectedNode, depth + 1);
  }
}

/**
 * Controlador del panel lateral Inspector de Cargo / Área.
 */
export class InspectorController {
  private titleSnapshotPending = true;

  public constructor(
    private readonly store: WorkspaceStore,
    private readonly confirmModal: ConfirmModalController,
  ) {}

  public bindEvents(): void {
    const inputTitle = document.getElementById('inputTitle') as HTMLTextAreaElement | null;
    inputTitle?.addEventListener('input', (e) => {
      const target = e.target as HTMLTextAreaElement;
      if (this.titleSnapshotPending) {
        this.store.pushSnapshotForPendingEdit();
        this.titleSnapshotPending = false;
      }
      this.store.updateSelectedNode({ title: target.value || 'SIN NOMBRE' }, false);
    });
    inputTitle?.addEventListener('blur', () => {
      this.titleSnapshotPending = true;
    });

    const inputStyle = document.getElementById('inputStyle') as HTMLSelectElement | null;
    inputStyle?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value as NodeStyle;
      this.store.updateSelectedNode({ style: val });
    });

    const inputRelation = document.getElementById('inputRelation') as HTMLSelectElement | null;
    inputRelation?.addEventListener('change', (e) => {
      const select = e.target as HTMLSelectElement;
      const val = select.value as RelationType;
      const res = this.store.updateSelectedNode({ type: val });
      if (!res.ok && res.message) {
        showToast(res.message);
        select.value = 'line';
      }
    });

    bindStaffingEvents(this.store);

    document.getElementById('btnMovePrev')?.addEventListener('click', () => {
      const res = this.store.moveSelectedSibling(-1);
      if (res.message) showToast(res.message);
    });
    document.getElementById('btnMoveNext')?.addEventListener('click', () => {
      const res = this.store.moveSelectedSibling(1);
      if (res.message) showToast(res.message);
    });

    const inputParent = document.getElementById('inputParent') as HTMLSelectElement | null;
    inputParent?.addEventListener('change', (e) => {
      const newParentId = (e.target as HTMLSelectElement).value;
      const selectedId = this.store.getSnapshot().selectedNodeId;
      const res = this.store.reparent(selectedId, newParentId);
      if (res.message) showToast(res.message);
    });

    document.getElementById('btnAddLine')?.addEventListener('click', () => {
      const res = this.store.addChild('line');
      if (res.message) showToast(res.message);
    });
    document.getElementById('btnAddStaff')?.addEventListener('click', () => {
      const res = this.store.addChild('staff');
      if (res.message) showToast(res.message);
    });
    document.getElementById('btnDeleteNode')?.addEventListener('click', () => {
      this.requestDelete();
    });
  }

  public render(state: StoreSnapshot): void {
    const found = findNodeAndParent(state.selectedNodeId, state.activeChart.orgTree);
    if (!found) return;
    const { node, parent } = found;

    renderBasicInputs(node);
    renderStaffingInputs(node);

    const isRoot = !parent;
    const isStaff = node.type === 'staff';
    setDisplay('typeControlWrapper', !isRoot);
    setDisplay('deleteWrapper', !isRoot);
    setDisplay('reorderWrapper', !isRoot);
    setDisplay('addDependencyWrapper', !isStaff);
    setDisplay('staffNoChildrenHint', isStaff);

    const badge = document.getElementById('nodeBadge');
    if (badge) {
      badge.textContent = isRoot ? 'Nivel Máximo' : isStaff ? 'Staff Lateral' : 'Área / Cargo';
    }

    if (parent) {
      this.renderReorderControls(state.activeChart.orgTree, node, parent);
    }
  }

  private renderReorderControls(tree: OrgNode, node: OrgNode, parent: OrgNode): void {
    const isStaff = node.type === 'staff';
    const siblings = parent.children.filter((c) => c.type === node.type);
    const idx = siblings.findIndex((c) => c.id === node.id);

    const btnPrev = document.getElementById('btnMovePrev') as HTMLButtonElement | null;
    const btnNext = document.getElementById('btnMoveNext') as HTMLButtonElement | null;
    if (btnPrev) {
      btnPrev.textContent = isStaff ? '↑ Subir' : '← Izquierda';
      btnPrev.disabled = idx <= 0;
    }
    if (btnNext) {
      btnNext.textContent = isStaff ? '↓ Bajar' : 'Derecha →';
      btnNext.disabled = idx === -1 || idx >= siblings.length - 1;
    }

    const select = document.getElementById('inputParent') as HTMLSelectElement | null;
    if (select) {
      select.innerHTML = '';
      collectEligibleParents(select, tree, node, 0);
      select.value = parent.id;
    }
  }

  private requestDelete(): void {
    const state = this.store.getSnapshot();
    const found = findNodeAndParent(state.selectedNodeId, state.activeChart.orgTree);
    if (!found || !found.parent) {
      showToast('No se puede eliminar la Gerencia General.');
      return;
    }
    const branchNote = found.node.children.length > 0 ? ' y toda su rama dependiente' : '';
    this.confirmModal.open(
      'Eliminar cargo',
      `¿Seguro que deseas eliminar "${found.node.title}"${branchNote}? Puedes revertirlo con Deshacer (Ctrl+Z).`,
      () => {
        const res = this.store.deleteSelectedNode();
        if (res.message) showToast(res.message);
      },
    );
  }
}
