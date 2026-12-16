import { afterEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { createDefaultWorkspace } from '../../src/domain/index.ts';
import { WorkspaceStore } from '../../src/state/index.ts';
import { MetaModalController } from '../../src/ui/index.ts';

function setup(): { store: WorkspaceStore; metaModal: MetaModalController } {
  document.documentElement.innerHTML = INDEX_HTML;
  const store = new WorkspaceStore(createDefaultWorkspace());
  const metaModal = new MetaModalController(store);
  metaModal.bindEvents();
  return { store, metaModal };
}

function dispatchChangeWithFiles(input: HTMLInputElement, files: File[]): void {
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function makeFile(name: string, type: string, size?: number): File {
  const file = new File(['contenido'], name, { type });
  if (size !== undefined) {
    Object.defineProperty(file, 'size', { value: size, configurable: true });
  }
  return file;
}

describe('ui/meta-modal', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('abre el modal con los datos SGC y permite editar y eliminar filas de versiones', () => {
    const { store } = setup();
    document.getElementById('btnOpenMeta')?.click();
    const modal = document.getElementById('modal-meta') as HTMLElement;
    expect(modal.classList.contains('hidden')).toBe(false);
    expect((document.getElementById('metaLogo') as HTMLInputElement).value).toBe('Mi Empresa');
    expect((document.getElementById('metaVersion') as HTMLInputElement).value).toBe('04');

    const container = document.getElementById('modalVersionsList') as HTMLElement;
    expect(container.querySelectorAll('[data-remove-idx]')).toHaveLength(4);

    const descInput = container.querySelector(
      'input[data-idx="1"][data-field="desc"]',
    ) as HTMLInputElement;
    descInput.value = 'Descripción editada';
    descInput.dispatchEvent(new Event('input', { bubbles: true }));

    // Eventos inválidos del contenedor se ignoran sin alterar el borrador
    container.dispatchEvent(new Event('input', { bubbles: true }));
    container.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    const invalidRemove = document.createElement('button');
    invalidRemove.setAttribute('data-remove-idx', 'no-numero');
    container.appendChild(invalidRemove);
    invalidRemove.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(container.querySelectorAll('[data-remove-idx]')).toHaveLength(5);

    const firstRemove = container.querySelector('[data-remove-idx="0"]') as HTMLButtonElement;
    firstRemove.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(container.querySelectorAll('[data-field="ver"]')).toHaveLength(3);

    document.getElementById('btnSaveMeta')?.click();
    const savedVersions = store.getSnapshot().activeChart.docMeta.versions;
    expect(savedVersions).toHaveLength(3);
    expect(savedVersions[0]?.ver).toBe('02');
    expect(savedVersions[0]?.desc).toBe('Descripción editada');
  });

  it('agrega filas usando el responsable disponible o el valor por defecto', () => {
    const { store } = setup();
    document.getElementById('btnOpenMeta')?.click();

    (document.getElementById('metaElaborado') as HTMLInputElement).value = '';
    document.getElementById('btnAddVersionRow')?.click();
    expect((document.getElementById('metaVersion') as HTMLInputElement).value).toBe('05');
    const container = document.getElementById('modalVersionsList') as HTMLElement;
    let rows = container.querySelectorAll('[data-field="resp"]');
    expect((rows[rows.length - 1] as HTMLInputElement).value).toBe('Responsable SGC');

    (document.getElementById('metaElaborado') as HTMLInputElement).value = 'Juan Pérez';
    document.getElementById('btnAddVersionRow')?.click();
    rows = container.querySelectorAll('[data-field="resp"]');
    expect((rows[rows.length - 1] as HTMLInputElement).value).toBe('Juan Pérez');
    expect((document.getElementById('metaVersion') as HTMLInputElement).value).toBe('06');

    (document.getElementById('metaLogo') as HTMLInputElement).value = '   ';
    document.getElementById('btnSaveMeta')?.click();
    const meta = store.getSnapshot().activeChart.docMeta;
    expect(meta.logo).toBe('Mi Empresa');
    expect(meta.preparedBy).toBe('Juan Pérez');
    expect(meta.versions).toHaveLength(6);
    expect(meta.versions[5]?.resp).toBe('Juan Pérez');
    expect(document.getElementById('toastMsg')?.textContent).toBe('Datos SGC actualizados correctamente');
  });

  it('cierra el modal por X, Cancelar y clic en el fondo, pero no al hacer clic dentro', () => {
    const { metaModal } = setup();
    const modal = document.getElementById('modal-meta') as HTMLElement;

    metaModal.open();
    document.getElementById('btnCloseMetaX')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    metaModal.open();
    document.getElementById('btnCancelMeta')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    metaModal.open();
    const innerInput = document.getElementById('metaLogo') as HTMLInputElement;
    innerInput.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(false);

    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);

    metaModal.open();
    modal.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(modal.getAttribute('role')).toBe('dialog');
  });

  it('tolera que falten campos del formulario al abrir, agregar filas y guardar', () => {
    const { store, metaModal } = setup();
    document.getElementById('metaVersion')?.remove();
    document.getElementById('metaElaborado')?.remove();
    document.getElementById('metaLogo')?.remove();
    document.getElementById('metaLogoPreview')?.remove();

    expect(() => metaModal.open()).not.toThrow();
    document.getElementById('btnAddVersionRow')?.click();

    document.getElementById('btnSaveMeta')?.click();
    const meta = store.getSnapshot().activeChart.docMeta;
    expect(meta.logo).toBe('Mi Empresa');
    expect(meta.preparedBy).toBe('');
    expect(meta.versions).toHaveLength(5);
    expect(meta.versions[4]?.resp).toBe('Responsable SGC');
  });

  it('tolera que falte el botón de limpiar logo al actualizar la vista previa', () => {
    const { metaModal } = setup();
    document.getElementById('btnClearLogoImage')?.remove();
    expect(() => metaModal.open()).not.toThrow();
  });

  it('sube una imagen válida, muestra la vista previa y permite limpiarla', () => {
    class MockFileReader {
      public result: string | null = null;
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public readAsDataURL(file: File): void {
        this.result = `data:${file.type};base64,QUJD`;
        this.onload?.();
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);

    const { metaModal } = setup();
    const logoInput = document.getElementById('metaLogoFile') as HTMLInputElement;
    const uploadSpy = vi.spyOn(logoInput, 'click').mockImplementation(() => undefined);
    document.getElementById('btnUploadLogo')?.click();
    expect(uploadSpy).toHaveBeenCalledOnce();

    metaModal.open();
    const preview = document.getElementById('metaLogoPreview') as HTMLImageElement;
    const clearBtn = document.getElementById('btnClearLogoImage') as HTMLButtonElement;
    expect(preview.classList.contains('hidden')).toBe(true);

    dispatchChangeWithFiles(logoInput, [makeFile('logo.png', 'image/png')]);
    expect(preview.src).toBe('data:image/png;base64,QUJD');
    expect(preview.classList.contains('hidden')).toBe(false);
    expect(clearBtn.classList.contains('hidden')).toBe(false);

    document.getElementById('btnClearLogoImage')?.click();
    expect(preview.classList.contains('hidden')).toBe(true);
    expect(preview.hasAttribute('src')).toBe(false);
    expect(clearBtn.classList.contains('hidden')).toBe(true);

    dispatchChangeWithFiles(logoInput, []);
    expect(clearBtn.classList.contains('hidden')).toBe(true);
  });

  it('rechaza archivos con tipo inválido o tamaño excesivo y advierte errores de lectura', () => {
    const { metaModal } = setup();
    metaModal.open();
    const logoInput = document.getElementById('metaLogoFile') as HTMLInputElement;
    const toast = document.getElementById('toastMsg');

    dispatchChangeWithFiles(logoInput, [makeFile('doc.pdf', 'application/pdf')]);
    expect(toast?.textContent).toBe('Formato no válido. Usa PNG, JPG, SVG o WebP.');

    dispatchChangeWithFiles(logoInput, [makeFile('grande.png', 'image/png', 500 * 1024 + 1)]);
    expect(toast?.textContent).toBe('La imagen supera los 500 KB permitidos.');

    class FailingFileReader {
      public result: string | null = null;
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public readAsDataURL(): void {
        this.onerror?.();
      }
    }
    vi.stubGlobal('FileReader', FailingFileReader);
    dispatchChangeWithFiles(logoInput, [makeFile('error.png', 'image/png')]);
    expect(toast?.textContent).toBe('No se pudo leer el archivo de imagen.');
  });

  it('deja la vista previa vacía si el FileReader no devuelve texto', () => {
    class NullResultReader {
      public result: string | ArrayBuffer | null = null;
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public readAsDataURL(): void {
        this.result = null;
        this.onload?.();
      }
    }
    vi.stubGlobal('FileReader', NullResultReader);

    const { metaModal } = setup();
    metaModal.open();
    const logoInput = document.getElementById('metaLogoFile') as HTMLInputElement;
    dispatchChangeWithFiles(logoInput, [makeFile('logo.png', 'image/png')]);
    const preview = document.getElementById('metaLogoPreview') as HTMLImageElement;
    expect(preview.classList.contains('hidden')).toBe(true);
    expect(preview.hasAttribute('src')).toBe(false);
  });

  it('muestra la vista previa cuando el documento activo ya tiene logo guardado', () => {
    const { store, metaModal } = setup();
    store.updateMeta({
      ...store.getSnapshot().activeChart.docMeta,
      logoImage: 'data:image/png;base64,EXISTENTE',
    });
    metaModal.open();
    const preview = document.getElementById('metaLogoPreview') as HTMLImageElement;
    expect(preview.src).toBe('data:image/png;base64,EXISTENTE');
    expect(preview.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('btnClearLogoImage')?.classList.contains('hidden')).toBe(false);
  });
});
