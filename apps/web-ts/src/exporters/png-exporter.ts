import type { CompanyTheme, DocumentMeta, OrgNode } from '../domain/index.ts';
import { buildStandaloneSvg } from '../layout/index.ts';
import { getSafeVersionTag, triggerBlobDownload } from './download.ts';

/**
 * Renderiza el SVG autónomo a un Canvas 2x con fondo blanco y descarga PNG.
 */
export function exportChartToPng(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  theme?: CompanyTheme,
): Promise<boolean> {
  const { svg, layout } = buildStandaloneSvg(orgTree, { theme });
  const scale = 2;
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(layout.viewBox.width * scale);
      canvas.height = Math.round(layout.viewBox.height * scale);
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
