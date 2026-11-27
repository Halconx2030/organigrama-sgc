/**
 * Dispara el diálogo de impresión A4 Horizontal del navegador.
 */
export function exportChartToPdf(delayMs = 350): void {
  setTimeout(() => {
    window.print();
  }, delayMs);
}
