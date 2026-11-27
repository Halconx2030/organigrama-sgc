/**
 * Controlador de zoom sobre la hoja A4 Horizontal.
 */
export class ZoomController {
  private currentZoom = 1;

  public bindEvents(): void {
    document.getElementById('btnZoomOut')?.addEventListener('click', () => this.changeZoom(-0.1));
    document.getElementById('btnZoomIn')?.addEventListener('click', () => this.changeZoom(0.1));
    document.getElementById('btnZoomFit')?.addEventListener('click', () => this.fitZoom());
    window.addEventListener('resize', () => this.fitZoom());
  }

  public changeZoom(delta: number): void {
    this.currentZoom = Math.min(1.5, Math.max(0.35, Number((this.currentZoom + delta).toFixed(2))));
    this.applyZoom();
  }

  public fitZoom(): void {
    const workspace = document.getElementById('workspace');
    if (!workspace) return;
    const sheetWidthPx = 1122;
    const sheetHeightPx = 794;
    const scaleW = (workspace.clientWidth - 48) / sheetWidthPx;
    const scaleH = (workspace.clientHeight - 48) / sheetHeightPx;
    this.currentZoom = Math.min(1, Math.max(0.35, Number(Math.min(scaleW, scaleH).toFixed(2))));
    this.applyZoom();
  }

  private applyZoom(): void {
    const sheet = document.getElementById('a4Sheet');
    const label = document.getElementById('zoomLabel');
    if (sheet) {
      sheet.style.transform = `scale(${this.currentZoom})`;
    }
    if (label) {
      label.textContent = `${Math.round(this.currentZoom * 100)}%`;
    }
  }
}
