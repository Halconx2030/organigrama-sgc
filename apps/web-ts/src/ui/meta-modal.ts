import { cloneDeep, type DocumentMeta, type VersionEntry } from '../domain/index.ts';
import type { WorkspaceStore } from '../state/index.ts';
import { closeDialog, openDialog, trapDialogFocus } from './dialog-a11y.ts';
import { showToast } from './toast.ts';

const MAX_LOGO_BYTES = 500 * 1024;

function getInputVal(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
}

function setInputVal(id: string, value: string): void {
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (el) el.value = value;
}

/**
 * Controlador del modal de encabezado SGC, logo e historial de cambios.
 */
export class MetaModalController {
  private draftVersions: VersionEntry[] = [];
  private draftLogoImage = '';

  public constructor(private readonly store: WorkspaceStore) {}

  public bindEvents(): void {
    document.getElementById('btnOpenMeta')?.addEventListener('click', () => this.open());
    document.getElementById('btnCloseMetaX')?.addEventListener('click', () => this.close());
    document.getElementById('btnCancelMeta')?.addEventListener('click', () => this.close());
    document.getElementById('btnSaveMeta')?.addEventListener('click', () => this.save());
    document.getElementById('btnAddVersionRow')?.addEventListener('click', () => this.addRow());

    const logoInput = document.getElementById('metaLogoFile') as HTMLInputElement | null;
    document.getElementById('btnUploadLogo')?.addEventListener('click', () => logoInput?.click());
    logoInput?.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement;
      const file = target.files?.[0];
      if (file) this.handleLogoFile(file);
      target.value = '';
    });

    document.getElementById('btnClearLogoImage')?.addEventListener('click', () => {
      this.draftLogoImage = '';
      this.updateLogoPreview();
    });

    this.bindVersionEvents();

    const modalEl = document.getElementById('modal-meta');
    modalEl?.addEventListener('click', (e) => {
      if (e.target === modalEl) this.close();
    });
    modalEl?.addEventListener('keydown', (e) => trapDialogFocus(modalEl, e));
  }

  private bindVersionEvents(): void {
    const versionsContainer = document.getElementById('modalVersionsList');
    versionsContainer?.addEventListener('input', (e) => {
      const target = e.target as HTMLElement;
      const idx = Number(target.getAttribute('data-idx'));
      const field = target.getAttribute('data-field') as keyof VersionEntry | null;
      const row = this.draftVersions[idx];
      if (Number.isInteger(idx) && field && row) {
        this.draftVersions[idx] = { ...row, [field]: (target as HTMLInputElement).value };
      }
    });
    versionsContainer?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-remove-idx]');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-remove-idx'));
      if (Number.isInteger(idx)) {
        this.draftVersions.splice(idx, 1);
        this.renderVersions();
      }
    });
  }

  public open(): void {
    const meta = this.store.getSnapshot().activeChart.docMeta;
    setInputVal('metaLogo', meta.logo);
    setInputVal('metaVersion', meta.version);
    setInputVal('metaDate', meta.date);
    setInputVal('metaElaborado', meta.preparedBy);
    setInputVal('metaCargoElab', meta.preparedRole);
    setInputVal('metaRevisado', meta.reviewedBy);
    setInputVal('metaCargoRev', meta.reviewedRole);
    setInputVal('metaAprobado', meta.approvedBy);
    setInputVal('metaCargoApr', meta.approvedRole);

    this.draftVersions = cloneDeep([...meta.versions]);
    this.draftLogoImage = meta.logoImage;
    this.updateLogoPreview();
    this.renderVersions();

    const modal = document.getElementById('modal-meta');
    openDialog(modal, {
      labelledBy: 'metaTitle',
      initialFocus: document.getElementById('metaLogo'),
    });
  }

  public close(): void {
    closeDialog(document.getElementById('modal-meta'));
  }

  private addRow(): void {
    const nextNum = String(this.draftVersions.length + 1).padStart(2, '0');
    const today = new Date().toLocaleDateString('es-CL').replace(/\//g, '-');
    this.draftVersions.push({
      ver: nextNum,
      desc: 'Actualización de estructura organizacional',
      resp: getInputVal('metaElaborado') || 'Responsable SGC',
      date: today,
    });
    setInputVal('metaVersion', nextNum);
    setInputVal('metaDate', today);
    this.renderVersions();
  }

  private save(): void {
    const nextMeta: DocumentMeta = {
      logo: getInputVal('metaLogo').trim() || 'Mi Empresa',
      logoImage: this.draftLogoImage,
      version: getInputVal('metaVersion'),
      date: getInputVal('metaDate'),
      preparedBy: getInputVal('metaElaborado'),
      preparedRole: getInputVal('metaCargoElab'),
      reviewedBy: getInputVal('metaRevisado'),
      reviewedRole: getInputVal('metaCargoRev'),
      approvedBy: getInputVal('metaAprobado'),
      approvedRole: getInputVal('metaCargoApr'),
      versions: cloneDeep(this.draftVersions),
    };
    this.store.updateMeta(nextMeta);
    this.close();
    showToast('Datos SGC actualizados correctamente');
  }

  private updateLogoPreview(): void {
    const preview = document.getElementById('metaLogoPreview') as HTMLImageElement | null;
    const btnClear = document.getElementById('btnClearLogoImage');
    if (!preview || !btnClear) return;
    if (this.draftLogoImage) {
      preview.src = this.draftLogoImage;
      preview.classList.remove('hidden');
      btnClear.classList.remove('hidden');
    } else {
      preview.removeAttribute('src');
      preview.classList.add('hidden');
      btnClear.classList.add('hidden');
    }
  }

  private handleLogoFile(file: File): void {
    if (!file.type.startsWith('image/')) {
      showToast('Formato no válido. Usa PNG, JPG, SVG o WebP.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      showToast('La imagen supera los 500 KB permitidos.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.draftLogoImage = typeof reader.result === 'string' ? reader.result : '';
      this.updateLogoPreview();
    };
    reader.onerror = () => showToast('No se pudo leer el archivo de imagen.');
    reader.readAsDataURL(file);
  }

  private renderVersions(): void {
    const container = document.getElementById('modalVersionsList');
    if (!container) return;
    container.innerHTML = '';

    this.draftVersions.forEach((v, idx) => {
      const row = document.createElement('div');
      row.className = 'grid grid-cols-12 gap-1.5 items-center bg-slate-50 p-1.5 rounded border border-slate-200';
      const fields: Array<{ key: keyof VersionEntry; span: string; ph: string; label: string }> = [
        { key: 'ver', span: 'col-span-2', ph: 'Ver.', label: 'Versión' },
        { key: 'desc', span: 'col-span-5', ph: 'Descripción', label: 'Descripción' },
        { key: 'resp', span: 'col-span-2', ph: 'Responsable', label: 'Responsable' },
        { key: 'date', span: 'col-span-2', ph: 'Fecha', label: 'Fecha' },
      ];
      for (const f of fields) {
        const input = document.createElement('input');
        input.type = 'text';
        input.value = v[f.key];
        input.placeholder = f.ph;
        input.className = `${f.span} border rounded px-1.5 py-1`;
        input.setAttribute('data-field', f.key);
        input.setAttribute('data-idx', String(idx));
        input.setAttribute('aria-label', `${f.label} - fila ${idx + 1}`);
        row.appendChild(input);
      }
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'col-span-1 text-rose-600 hover:bg-rose-100 rounded py-1 font-bold text-center';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('data-remove-idx', String(idx));
      removeBtn.setAttribute('aria-label', `Eliminar registro ${idx + 1}`);
      row.appendChild(removeBtn);
      container.appendChild(row);
    });
  }
}
