import type { CompanyTheme, DocumentMeta, OrgNode } from '../domain/index.ts';
import { buildStandaloneSvg } from '../layout/index.ts';
import { getSafeVersionTag, triggerBlobDownload } from './download.ts';

export const MAX_PNG_SIDE = 8192;
export const MAX_PNG_PIXELS = 32_000_000;

/**
 * Renderiza el SVG autónomo a un Canvas 2x con fondo blanco y descarga PNG.
 * Si el lienzo excede los límites del navegador devuelve false sin bloquear la UI.
 */
export function exportChartToPng(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  theme?: CompanyTheme,
): Promise<boolean> {
  const { svg, layout } = buildStandaloneSvg(orgTree, { theme });
  const scale = 2;
  const width = Math.round(layout.viewBox.width * scale);
  const height = Math.round(layout.viewBox.height * scale);
  if (width > MAX_PNG_SIDE || height > MAX_PNG_SIDE || width * height > MAX_PNG_PIXELS) {
    return Promise.resolve(false);
  }

  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(false);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      canvas.toBlob((pngBlob) => {
        if (!pngBlob) {
          resolve(false);
          return;
        }
        triggerBlobDownload(pngBlob, `organigrama_sgc_v${getSafeVersionTag(docMeta.version)}.png`);
        resolve(true);
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };
    img.src = url;
  });
}
