/**
 * Utilidades de descarga segura de archivos en el navegador.
 */

export function getSafeVersionTag(version: string): string {
  const cleaned = String(version || '01').replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || '01';
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
