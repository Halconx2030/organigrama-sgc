import type { CompanyTheme, DocumentMeta, OrgNode } from '../domain/index.ts';
import { buildStandaloneSvg } from '../layout/index.ts';
import { getSafeVersionTag, triggerBlobDownload } from './download.ts';

/**
 * Exporta el organigrama como archivo vectorial SVG autónomo con fondo blanco.
 */
export function exportChartToSvg(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  theme?: CompanyTheme,
): string {
  const { svg } = buildStandaloneSvg(orgTree, { theme });
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, `organigrama_sgc_v${getSafeVersionTag(docMeta.version)}.svg`);
  return svg;
}
