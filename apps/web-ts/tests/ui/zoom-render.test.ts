import { afterEach, describe, expect, it, vi } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { DEFAULT_COMPANY_THEME, DEFAULT_META, DEFAULT_ORG_DATA } from '../../src/domain/index.ts';
import {
  ConfirmModalController,
  ZoomController,
  renderA4Sheet,
  showToast,
} from '../../src/ui/index.ts';

function loadIndexHtml(): void {
  document.documentElement.innerHTML = INDEX_HTML;
}

describe('ui/zoom-controls', () => {
  const controllers: ZoomController[] = [];

  function bindZoom(): ZoomController {
    const zoom = new ZoomController();
    zoom.bindEvents();
    controllers.push(zoom);
    return zoom;
  }

  afterEach(() => {
    for (const controller of controllers.splice(0)) controller.destroy();
    vi.restoreAllMocks();
  });

  it('aplica zoom con botones, límites y etiqueta porcentual', () => {
    loadIndexHtml();
    bindZoom();
    const sheet = document.getElementById('a4Sheet') as HTMLElement;
    const label = document.getElementById('zoomLabel') as HTMLElement;

    document.getElementById('btnZoomIn')?.click();
    expect(label.textContent).toBe('110%');
    expect(sheet.style.transform).toBe('scale(1.1)');

    document.getElementById('btnZoomOut')?.click();
    document.getElementById('btnZoomOut')?.click();
    expect(label.textContent).toBe('90%');
    expect(sheet.style.transform).toBe('scale(0.9)');

    for (let i = 0; i < 15; i += 1) {
      document.getElementById('btnZoomOut')?.click();
    }
    expect(label.textContent).toBe('35%');

    for (let i = 0; i < 25; i += 1) {
      document.getElementById('btnZoomIn')?.click();
    }
    expect(label.textContent).toBe('150%');
    expect(sheet.style.transform).toBe('scale(1.5)');
  });

  it('ajusta el zoom al espacio disponible con botón y evento resize', () => {
    loadIndexHtml();
    const workspace = document.getElementById('workspace') as HTMLElement;
    // Padding real del lienzo (28px laterales y 86px inferiores para la barra flotante).
    workspace.style.padding = '28px 28px 86px';
    Object.defineProperty(workspace, 'clientWidth', { configurable: true, value: 1000 });
    Object.defineProperty(workspace, 'clientHeight', { configurable: true, value: 800 });
    bindZoom();

    document.getElementById('btnZoomFit')?.click();
    // Ancho útil 944/1122 = 0.84; alto útil 686/794 = 0.86 → manda el ancho.
    expect(document.getElementById('zoomLabel')?.textContent).toBe('84%');
    const sheet = document.getElementById('a4Sheet') as HTMLElement;
    expect(sheet.style.transform).toBe('scale(0.84)');

    // La caja de layout se compensa para que no aparezcan scrollbars fantasma.
    expect(Number.parseFloat(sheet.style.marginLeft)).toBeCloseTo((1122 * (0.84 - 1)) / 2, 2);
    expect(Number.parseFloat(sheet.style.marginRight)).toBeCloseTo((1122 * (0.84 - 1)) / 2, 2);
    expect(Number.parseFloat(sheet.style.marginBottom)).toBeCloseTo(794 * (0.84 - 1), 2);

    Object.defineProperty(workspace, 'clientWidth', { configurable: true, value: 2000 });
    Object.defineProperty(workspace, 'clientHeight', { configurable: true, value: 2000 });
    window.dispatchEvent(new Event('resize'));
    expect(document.getElementById('zoomLabel')?.textContent).toBe('100%');
    expect(sheet.style.marginLeft).toBe('0px');
    expect(sheet.style.marginBottom).toBe('0px');
  });

  it('mantiene el zoom manual al redimensionar y vuelve a ajustar tras pulsar Ajustar', () => {
    loadIndexHtml();
    const workspace = document.getElementById('workspace') as HTMLElement;
    Object.defineProperty(workspace, 'clientWidth', { configurable: true, value: 1000 });
    Object.defineProperty(workspace, 'clientHeight', { configurable: true, value: 800 });
    bindZoom();

    document.getElementById('btnZoomIn')?.click();
    expect(document.getElementById('zoomLabel')?.textContent).toBe('110%');
    window.dispatchEvent(new Event('resize'));
    expect(document.getElementById('zoomLabel')?.textContent).toBe('110%');

    Object.defineProperty(workspace, 'clientWidth', { configurable: true, value: 2000 });
    Object.defineProperty(workspace, 'clientHeight', { configurable: true, value: 2000 });
    document.getElementById('btnZoomFit')?.click();
    expect(document.getElementById('zoomLabel')?.textContent).toBe('100%');
  });

  it('no falla sin workspace ni elementos de hoja/etiqueta', () => {
    loadIndexHtml();
    const zoom = bindZoom();
    document.getElementById('a4Sheet')?.remove();
    document.getElementById('zoomLabel')?.remove();
    expect(() => zoom.changeZoom(0.1)).not.toThrow();

    document.getElementById('workspace')?.remove();
    expect(() => zoom.fitZoom()).not.toThrow();
    expect(() => zoom.changeZoom(-0.1)).not.toThrow();

    document.body.innerHTML = '<div></div>';
    const sparseZoom = new ZoomController();
    expect(() => sparseZoom.bindEvents()).not.toThrow();
    expect(() => sparseZoom.destroy()).not.toThrow();
    window.dispatchEvent(new Event('resize'));
    expect(() => sparseZoom.fitZoom()).not.toThrow();
  });
});

describe('ui/a4-sheet-renderer', () => {
  it('alterna entre logo de imagen y logo de texto, y marca las últimas versiones', () => {
    loadIndexHtml();
    renderA4Sheet(
      DEFAULT_ORG_DATA,
      { ...DEFAULT_META, logoImage: 'data:image/png;base64,LOGO' },
      'root',
      DEFAULT_COMPANY_THEME,
    );
    const img = document.getElementById('docLogoImg') as HTMLImageElement;
    const text = document.getElementById('docLogo') as HTMLElement;
    expect(img.src).toBe('data:image/png;base64,LOGO');
    expect(img.classList.contains('hidden')).toBe(false);
    expect(text.classList.contains('hidden')).toBe(true);

    renderA4Sheet(DEFAULT_ORG_DATA, { ...DEFAULT_META, logo: 'Empresa Texto' }, 'root', DEFAULT_COMPANY_THEME);
    expect(img.hasAttribute('src')).toBe(false);
    expect(img.classList.contains('hidden')).toBe(true);
    expect(text.classList.contains('hidden')).toBe(false);
    expect(text.textContent).toBe('Empresa Texto');

    const tbody = document.getElementById('versionTableBody') as HTMLElement;
    const lastRow = tbody.lastElementChild as HTMLElement;
    expect(lastRow.querySelectorAll('strong')).toHaveLength(2);
    expect(document.getElementById('docVersion')?.textContent).toBe('04');
    expect(document.getElementById('docPageTotal')?.textContent).toMatch(/^1 de \d+$/);
  });

  it('tolera que falten contenedores del encabezado, tabla y SVG', () => {
    loadIndexHtml();
    for (const id of ['docLogo', 'docLogoImg', 'versionTableBody', 'orgSvg']) {
      document.getElementById(id)?.remove();
    }
    expect(() =>
      renderA4Sheet(DEFAULT_ORG_DATA, DEFAULT_META, 'root', DEFAULT_COMPANY_THEME),
    ).not.toThrow();
    expect(() => renderA4Sheet(DEFAULT_ORG_DATA, DEFAULT_META, 'root', DEFAULT_COMPANY_THEME)).not.toThrow();

    document.body.innerHTML = '';
    expect(() =>
      renderA4Sheet(DEFAULT_ORG_DATA, DEFAULT_META, 'root', DEFAULT_COMPANY_THEME),
    ).not.toThrow();
  });
});

describe('ui/toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('muestra el toast, reinicia su temporizador y lo oculta tras 3 segundos', () => {
    vi.useFakeTimers();
    loadIndexHtml();
    const toast = document.getElementById('toastMsg') as HTMLElement;

    showToast('Hola');
    expect(toast.textContent).toBe('Hola');
    expect(toast.classList.contains('opacity-0')).toBe(false);

    vi.advanceTimersByTime(2000);
    showToast('Nuevo mensaje');
    expect(toast.textContent).toBe('Nuevo mensaje');

    vi.advanceTimersByTime(2000);
    expect(toast.classList.contains('opacity-0')).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(toast.classList.contains('opacity-0')).toBe(true);
    expect(toast.classList.contains('translate-y-20')).toBe(true);

    toast.remove();
    expect(() => showToast('Sin contenedor')).not.toThrow();
  });
});

describe('ui/confirm-modal', () => {
  it('abre con foco seguro en Cancelar, confirma una sola vez y limpia la acción', () => {
    loadIndexHtml();
    const confirmModal = new ConfirmModalController();
    confirmModal.bindEvents();
    const modal = document.getElementById('modal-confirm') as HTMLElement;
    const action = vi.fn();

    confirmModal.open('Eliminar', '¿Confirmar?', action);
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(document.getElementById('confirmTitle')?.textContent).toBe('Eliminar');
    expect(document.getElementById('confirmMessage')?.textContent).toBe('¿Confirmar?');
    expect(document.activeElement?.id).toBe('btnConfirmCancel');

    document.getElementById('btnConfirmOk')?.click();
    expect(action).toHaveBeenCalledOnce();
    expect(modal.classList.contains('hidden')).toBe(true);
    document.getElementById('btnConfirmOk')?.click();
    expect(action).toHaveBeenCalledOnce();
  });

  it('cierra sin ejecutar por X, Cancelar, fondo y teclado', () => {
    loadIndexHtml();
    const confirmModal = new ConfirmModalController();
    confirmModal.bindEvents();
    const modal = document.getElementById('modal-confirm') as HTMLElement;
    const action = vi.fn();

    confirmModal.open('T', 'M', action);
    document.getElementById('btnConfirmCloseX')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);

    confirmModal.open('T', 'M', action);
    document.getElementById('btnConfirmCancel')?.click();
    expect(modal.classList.contains('hidden')).toBe(true);
    document.getElementById('btnConfirmOk')?.click();
    expect(action).not.toHaveBeenCalled();

    confirmModal.open('T', 'M', action);
    (document.getElementById('confirmTitle') as HTMLElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    expect(modal.classList.contains('hidden')).toBe(false);
    modal.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);

    confirmModal.open('T', 'M', action);
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(modal.getAttribute('role')).toBe('dialog');
  });

  it('tolera que falten textos del modal al abrir', () => {
    loadIndexHtml();
    document.getElementById('confirmTitle')?.remove();
    document.getElementById('confirmMessage')?.remove();
    const confirmModal = new ConfirmModalController();
    confirmModal.bindEvents();
    const action = vi.fn();
    expect(() => confirmModal.open('T', 'M', action)).not.toThrow();
    document.getElementById('btnConfirmOk')?.click();
    expect(action).toHaveBeenCalledOnce();
  });
});
