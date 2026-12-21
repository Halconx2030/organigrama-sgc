const SHEET_WIDTH_PX = 1122;
const SHEET_HEIGHT_PX = 794;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 1.5;

function toPx(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Controlador de zoom sobre la hoja A4 Horizontal.
 *
 * El escalado se aplica con `transform` sobre la hoja y se compensan los márgenes
 * para que su caja de layout ocupe el tamaño visual resultante: así el lienzo centra
 * la hoja sin barras de desplazamiento fantasma ni recortes.
 */
export class ZoomController {
  private currentZoom = 1;
  private fitMode = true;

  private readonly onZoomOut = (): void => this.changeZoom(-0.1);
  private readonly onZoomIn = (): void => this.changeZoom(0.1);
  private readonly onZoomFit = (): void => this.fitZoom();
  private readonly onResize = (): void => {
    if (this.fitMode) this.fitZoom();
  };

  public bindEvents(): void {
    document.getElementById('btnZoomOut')?.addEventListener('click', this.onZoomOut);
    document.getElementById('btnZoomIn')?.addEventListener('click', this.onZoomIn);
    document.getElementById('btnZoomFit')?.addEventListener('click', this.onZoomFit);
    window.addEventListener('resize', this.onResize);
  }

  /** Retira los listeners registrados por `bindEvents`. */
  public destroy(): void {
    document.getElementById('btnZoomOut')?.removeEventListener('click', this.onZoomOut);
    document.getElementById('btnZoomIn')?.removeEventListener('click', this.onZoomIn);
    document.getElementById('btnZoomFit')?.removeEventListener('click', this.onZoomFit);
    window.removeEventListener('resize', this.onResize);
  }

  public changeZoom(delta: number): void {
    this.fitMode = false;
    this.currentZoom = Math.min(
      MAX_ZOOM,
      Math.max(MIN_ZOOM, Number((this.currentZoom + delta).toFixed(2))),
    );
    this.applyZoom();
  }

  public fitZoom(): void {
    const workspace = document.getElementById('workspace');
    if (!workspace) return;
    // Descontar el padding real del lienzo (incluye el espacio reservado para la
    // barra flotante de zoom) para que la hoja completa quede visible.
    const style = getComputedStyle(workspace);
    const horizontalPadding = toPx(style.paddingLeft) + toPx(style.paddingRight);
    const verticalPadding = toPx(style.paddingTop) + toPx(style.paddingBottom);
    const availableWidth = Math.max(0, workspace.clientWidth - horizontalPadding);
    const availableHeight = Math.max(0, workspace.clientHeight - verticalPadding);
    const scaleW = availableWidth / SHEET_WIDTH_PX;
    const scaleH = availableHeight / SHEET_HEIGHT_PX;
    this.currentZoom = Math.min(1, Math.max(MIN_ZOOM, Number(Math.min(scaleW, scaleH).toFixed(2))));
    this.fitMode = true;
    this.applyZoom();
  }

  private applyZoom(): void {
    const sheets = new Set<HTMLElement>();
    document
      .querySelectorAll<HTMLElement>('#workspace .a4-sheet')
      .forEach((sheet) => sheets.add(sheet));
    const primary = document.getElementById('a4Sheet');
    if (primary) sheets.add(primary);
    const label = document.getElementById('zoomLabel');
    for (const sheet of sheets) {
      sheet.style.transform = `scale(${this.currentZoom})`;
      // La caja de layout debe medir lo mismo que la hoja escalada (origen: top center).
      const extraWidth = SHEET_WIDTH_PX * (this.currentZoom - 1);
      sheet.style.marginLeft = `${extraWidth / 2}px`;
      sheet.style.marginRight = `${extraWidth / 2}px`;
      sheet.style.marginBottom = `${SHEET_HEIGHT_PX * (this.currentZoom - 1)}px`;
    }
    if (label) {
      label.textContent = `${Math.round(this.currentZoom * 100)}%`;
    }
  }
}
