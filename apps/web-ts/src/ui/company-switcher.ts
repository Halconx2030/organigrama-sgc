import { listTemplates } from '../domain/index.ts';
import type { StoreSnapshot, WorkspaceStore } from '../state/index.ts';
import type { ConfirmModalController } from './confirm-modal.ts';
import { closeDialog, openDialog, trapDialogFocus } from './dialog-a11y.ts';
import { showToast } from './toast.ts';

/**
 * Controlador del selector Multi-Empresa y modal de gestión de empresas.
 */
export class CompanySwitcherController {
  public constructor(
    private readonly store: WorkspaceStore,
    private readonly confirmModal: ConfirmModalController,
  ) {}

  public bindEvents(): void {
    const selectCompany = document.getElementById('selectCompany') as HTMLSelectElement | null;
    selectCompany?.addEventListener('change', (e) => {
      this.store.selectCompany((e.target as HTMLSelectElement).value);
      showToast('Empresa activada');
    });

    const selectChart = document.getElementById('selectChart') as HTMLSelectElement | null;
    selectChart?.addEventListener('change', (e) => {
      this.store.selectChart((e.target as HTMLSelectElement).value);
    });

    document.getElementById('btnNewChart')?.addEventListener('click', () =>
      this.openNewChartModal(),
    );
    document.getElementById('btnDuplicateChart')?.addEventListener('click', () => {
      const activeChart = this.store.getSnapshot().activeChart;
      this.store.duplicateChartEntry(activeChart.chartId);
      showToast('Organigrama duplicado');
    });

    this.bindNewChartEvents();
    this.bindRenameAndDeleteChartEvents();

    document.getElementById('btnManageCompanies')?.addEventListener('click', () => this.openModal());
    document.getElementById('btnCloseCompanyX')?.addEventListener('click', () => this.closeModal());
    document.getElementById('btnCloseCompany')?.addEventListener('click', () => this.closeModal());

    document.getElementById('btnCreateCompany')?.addEventListener('click', () => this.handleCreateCompany());

    const modalEl = document.getElementById('modal-company');
    modalEl?.addEventListener('click', (e) => {
      if (e.target === modalEl) this.closeModal();
    });
    modalEl?.addEventListener('keydown', (e) => trapDialogFocus(modalEl, e));
  }

  private bindNewChartEvents(): void {
    document.getElementById('btnCloseNewChartX')?.addEventListener('click', () =>
      this.closeNewChartModal(),
    );
    document.getElementById('btnCancelNewChart')?.addEventListener('click', () =>
      this.closeNewChartModal(),
    );
    document.getElementById('btnCreateNewChart')?.addEventListener('click', () =>
      this.handleCreateChart(),
    );
    document.getElementById('newChartName')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.handleCreateChart();
    });
    const modalEl = document.getElementById('modal-new-chart');
    modalEl?.addEventListener('click', (e) => {
      if (e.target === modalEl) this.closeNewChartModal();
    });
    modalEl?.addEventListener('keydown', (e) => trapDialogFocus(modalEl, e));
  }

  private bindRenameAndDeleteChartEvents(): void {
    document.getElementById('btnRenameChart')?.addEventListener('click', () => this.openRenameModal());
    document.getElementById('btnCloseRenameChartX')?.addEventListener('click', () => this.closeRenameModal());
    document.getElementById('btnCancelRenameChart')?.addEventListener('click', () => this.closeRenameModal());
    document.getElementById('btnSaveRenameChart')?.addEventListener('click', () => this.saveRenameChart());
    document.getElementById('renameChartInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.saveRenameChart();
    });
    const renameModalEl = document.getElementById('modal-rename-chart');
    renameModalEl?.addEventListener('click', (e) => {
      if (e.target === renameModalEl) this.closeRenameModal();
    });
    renameModalEl?.addEventListener('keydown', (e) => trapDialogFocus(renameModalEl, e));

    document.getElementById('btnDeleteChart')?.addEventListener('click', () => {
      const activeChart = this.store.getSnapshot().activeChart;
      this.confirmModal.open(
        'Eliminar organigrama',
        `¿Seguro que deseas eliminar "${activeChart.name}"?`,
        () => {
          const res = this.store.deleteChartEntry(activeChart.chartId);
          if (res.message) showToast(res.message);
        },
      );
    });
  }

  public render(state: StoreSnapshot): void {
    const selectCompany = document.getElementById('selectCompany') as HTMLSelectElement | null;
    if (selectCompany) {
      selectCompany.innerHTML = '';
      for (const comp of state.workspace.companies) {
        const opt = document.createElement('option');
        opt.value = comp.companyId;
        opt.textContent = comp.name;
        selectCompany.appendChild(opt);
      }
      selectCompany.value = state.activeCompany.companyId;
    }

    const selectChart = document.getElementById('selectChart') as HTMLSelectElement | null;
    if (selectChart) {
      selectChart.innerHTML = '';
      for (const ch of state.activeCompany.charts) {
        const opt = document.createElement('option');
        opt.value = ch.chartId;
        opt.textContent = ch.name;
        selectChart.appendChild(opt);
      }
      selectChart.value = state.activeChart.chartId;
    }

    const btnDeleteChart = document.getElementById('btnDeleteChart') as HTMLButtonElement | null;
    if (btnDeleteChart) {
      btnDeleteChart.disabled = state.activeCompany.charts.length <= 1;
    }

    this.renderCompanyList(state);
  }

  public openNewChartModal(): void {
    const modal = document.getElementById('modal-new-chart');
    const select = document.getElementById('selectNewChartTemplate') as HTMLSelectElement | null;
    if (select) {
      select.innerHTML = '';
      const baseOption = document.createElement('option');
      baseOption.value = '';
      baseOption.textContent = 'Estructura base (vacía)';
      select.appendChild(baseOption);
      for (const template of listTemplates()) {
        const option = document.createElement('option');
        option.value = template.templateId;
        option.textContent = template.name;
        select.appendChild(option);
      }
      select.value = '';
    }
    const nameInput = document.getElementById('newChartName') as HTMLInputElement | null;
    if (nameInput) nameInput.value = '';
    openDialog(modal, {
      labelledBy: 'newChartTitle',
      initialFocus: select ?? nameInput,
    });
  }

  public closeNewChartModal(): void {
    closeDialog(document.getElementById('modal-new-chart'));
  }

  private handleCreateChart(): void {
    const templateId =
      (document.getElementById('selectNewChartTemplate') as HTMLSelectElement | null)?.value ?? '';
    const name =
      (document.getElementById('newChartName') as HTMLInputElement | null)?.value.trim() ?? '';
    if (templateId) {
      this.store.createChartFromTemplateEntry(templateId, name || undefined);
    } else {
      this.store.createChartEntry(name);
    }
    this.closeNewChartModal();
    showToast('Organigrama creado');
  }

  public openRenameModal(): void {
    const modal = document.getElementById('modal-rename-chart');
    const input = document.getElementById('renameChartInput') as HTMLInputElement | null;
    if (input) {
      input.value = this.store.getSnapshot().activeChart.name;
    }
    openDialog(modal, { labelledBy: 'renameChartTitle', initialFocus: input });
  }

  public closeRenameModal(): void {
    closeDialog(document.getElementById('modal-rename-chart'));
  }

  private saveRenameChart(): void {
    const input = document.getElementById('renameChartInput') as HTMLInputElement | null;
    const nextName = input?.value.trim() ?? '';
    if (!nextName) {
      showToast('Ingresa un nombre válido para el organigrama.');
      return;
    }
    const chartId = this.store.getSnapshot().activeChart.chartId;
    this.store.renameChartEntry(chartId, nextName);
    this.closeRenameModal();
    showToast('Organigrama renombrado');
  }

  public openModal(): void {
    const modal = document.getElementById('modal-company');
    openDialog(modal, {
      labelledBy: 'companyTitle',
      initialFocus: document.getElementById('newCompanyName'),
    });
    this.renderCompanyList(this.store.getSnapshot());
  }

  public closeModal(): void {
    closeDialog(document.getElementById('modal-company'));
  }

  private handleCreateCompany(): void {
    const readVal = (id: string, fallback: string): string =>
      (document.getElementById(id) as HTMLInputElement | null)?.value.trim() || fallback;

    const name = readVal('newCompanyName', 'Nueva Empresa');
    this.store.createCompanyProfile({
      name,
      taxId: readVal('newCompanyTaxId', ''),
      theme: {
        primaryColor: readVal('newThemePrimary', '#bce3fa'),
        highlightColor: readVal('newThemeHighlight', '#60a5fa'),
        softColor: readVal('newThemeSoft', '#d9e6fc'),
      },
    });
    const nameInput = document.getElementById('newCompanyName') as HTMLInputElement | null;
    const taxInput = document.getElementById('newCompanyTaxId') as HTMLInputElement | null;
    if (nameInput) nameInput.value = '';
    if (taxInput) taxInput.value = '';
    showToast(`Empresa "${name}" creada y activada`);
  }

  private renderCompanyList(state: StoreSnapshot): void {
    const container = document.getElementById('companyListContainer');
    if (!container) return;
    container.innerHTML = '';

    for (const company of state.workspace.companies) {
      const card = document.createElement('div');
      card.className = 'flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-white';

      const info = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'font-bold text-slate-800';
      title.textContent = company.name + (company.companyId === state.activeCompany.companyId ? ' (Activa)' : '');
      const sub = document.createElement('div');
      sub.className = 'text-[11px] text-slate-500';
      sub.textContent = `${company.charts.length} organigrama(s)${company.taxId ? ` • ${company.taxId}` : ''}`;
      info.appendChild(title);
      info.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1.5';

      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-semibold';
      dupBtn.textContent = 'Duplicar';
      dupBtn.addEventListener('click', () => {
        this.store.duplicateCompanyProfile(company.companyId);
        showToast('Empresa duplicada');
      });
      actions.appendChild(dupBtn);

      if (company.companyId !== state.activeCompany.companyId) {
        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = 'px-2 py-1 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded font-semibold';
        useBtn.textContent = 'Activar';
        useBtn.addEventListener('click', () => this.store.selectCompany(company.companyId));
        actions.appendChild(useBtn);
      }

      if (state.workspace.companies.length > 1) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded font-semibold';
        delBtn.textContent = 'Eliminar';
        delBtn.addEventListener('click', () => {
          this.confirmModal.open(
            'Eliminar empresa',
            `¿Deseas eliminar "${company.name}" y todos sus organigramas?`,
            () => {
              const res = this.store.deleteCompanyProfile(company.companyId);
              if (res.message) showToast(res.message);
            },
          );
        });
        actions.appendChild(delBtn);
      }

      card.appendChild(info);
      card.appendChild(actions);
      container.appendChild(card);
    }
  }
}
