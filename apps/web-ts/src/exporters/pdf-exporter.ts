import { DEFAULT_COMPANY_THEME, type CompanyTheme, type DocumentMeta, type OrgNode } from '../domain/index.ts';
import {
  BUS_OFFSET,
  H_GAP,
  STAFF_H,
  computeAdaptiveFontSize,
  computeLayout,
  computeManualCurve,
  groupHasManualPositions,
  paginateTree,
  wrapTextLines,
  type ConnectorCurve,
  type LayoutResult,
  type PageSlice,
  type PositionedNode,
} from '../layout/index.ts';
import { getSafeVersionTag, triggerBlobDownload } from './download.ts';

const TREE_TOP = 520;
const TREE_BOTTOM = 72;
const TREE_LEFT = 28;
const TREE_RIGHT = 814;

interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

function hexToRgb(hex: string): RgbColor {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!match) return { r: 0.85, g: 0.9, b: 0.96 };
  const value = Number.parseInt(match[1]!, 16);
  return {
    r: ((value >> 16) & 255) / 255,
    g: ((value >> 8) & 255) / 255,
    b: (value & 255) / 255,
  };
}

function fillCommand(color: RgbColor): string {
  return `${color.r.toFixed(3)} ${color.g.toFixed(3)} ${color.b.toFixed(3)} rg`;
}

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '.')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function pdfLiteral(text: string): string {
  return `(${sanitizeWinAnsi(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;
}

function textWidth(text: string, size: number): number {
  return text.length * size * 0.56;
}

function latin1Bytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }
  return bytes;
}

interface TreeTransform {
  readonly x: (value: number) => number;
  readonly y: (value: number) => number;
  readonly scale: number;
}

function buildPageTransforms(layouts: readonly LayoutResult[]): TreeTransform[] {
  const totalWidth =
    layouts.reduce((sum, layout) => sum + layout.viewBox.width, 0) +
    H_GAP * Math.max(layouts.length - 1, 0);
  const totalHeight = layouts.reduce(
    (max, layout) => Math.max(max, layout.viewBox.height),
    0,
  );
  const availableWidth = TREE_RIGHT - TREE_LEFT;
  const availableHeight = TREE_TOP - TREE_BOTTOM;
  const scale = Math.min(
    availableWidth / Math.max(totalWidth, 1),
    availableHeight / Math.max(totalHeight, 1),
  );
  const baseOffsetX = TREE_LEFT + (availableWidth - totalWidth * scale) / 2;

  let cursorX = 0;
  return layouts.map((layout) => {
    const viewBox = layout.viewBox;
    const offsetX = cursorX - viewBox.x;
    cursorX += viewBox.width + H_GAP;
    return {
      x: (value: number) => baseOffsetX + (offsetX + value) * scale,
      y: (value: number) => TREE_TOP - (value - viewBox.y) * scale,
      scale,
    };
  });
}

function nodeFill(node: PositionedNode, theme: CompanyTheme): RgbColor {
  if (node.style === 'soft') return hexToRgb(theme.softColor);
  if (node.style === 'highlight') return hexToRgb(theme.highlightColor);
  return hexToRgb(theme.primaryColor);
}

function curveCommand(stroke: string, curve: ConnectorCurve, transform: TreeTransform): string {
  const sx = transform.x(curve.start.x);
  const sy = transform.y(curve.start.y);
  const c1x = transform.x(curve.c1.x);
  const c1y = transform.y(curve.c1.y);
  const c2x = transform.x(curve.c2.x);
  const c2y = transform.y(curve.c2.y);
  const ex = transform.x(curve.end.x);
  const ey = transform.y(curve.end.y);
  return `${stroke} ${sx} ${sy} m ${c1x} ${c1y} ${c2x} ${c2y} ${ex} ${ey} c S`;
}

function collectConnectorCommands(node: PositionedNode, transform: TreeTransform): string[] {
  const commands: string[] = [];
  const stroke = '0.118 0.161 0.231 RG 0.9 w';
  const parentX = transform.x(node.x);
  const parentBottom = transform.y(node.y + node.height);
  const manual = groupHasManualPositions(node);

  if (node.lineChildren.length > 0) {
    if (manual) {
      for (const child of node.lineChildren) {
        commands.push(curveCommand(stroke, computeManualCurve(node, child), transform));
      }
    } else {
      const firstChild = node.lineChildren[0]!;
      const lastChild = node.lineChildren[node.lineChildren.length - 1]!;
      const busY = transform.y(firstChild.y - BUS_OFFSET);
      commands.push(`${stroke} ${parentX} ${parentBottom} m ${parentX} ${busY} l S`);
      if (node.lineChildren.length > 1) {
        commands.push(`${stroke} ${transform.x(firstChild.x)} ${busY} m ${transform.x(lastChild.x)} ${busY} l S`);
      }
      for (const child of node.lineChildren) {
        commands.push(`${stroke} ${transform.x(child.x)} ${busY} m ${transform.x(child.x)} ${transform.y(child.y)} l S`);
      }
    }
  } else if (node.staffChildren.length > 0 && !manual) {
    const lastStaff = node.staffChildren[node.staffChildren.length - 1]!;
    const trunkEnd = transform.y(lastStaff.y + STAFF_H / 2);
    commands.push(`${stroke} ${parentX} ${parentBottom} m ${parentX} ${trunkEnd} l S`);
  }

  for (const staff of node.staffChildren) {
    if (manual) {
      commands.push(curveCommand(stroke, computeManualCurve(node, staff), transform));
    } else {
      const midY = transform.y(staff.y + STAFF_H / 2);
      commands.push(
        `${stroke} ${parentX} ${midY} m ${transform.x(staff.x - staff.width / 2)} ${midY} l S`,
      );
    }
  }

  for (const child of node.lineChildren) {
    commands.push(...collectConnectorCommands(child, transform));
  }
  return commands;
}

function collectNodeCommands(node: PositionedNode, theme: CompanyTheme, transform: TreeTransform): string[] {
  const commands: string[] = [];
  const drawBox = (target: PositionedNode, isStaff: boolean): void => {
    const x = transform.x(target.x - target.width / 2);
    const y = transform.y(target.y + target.height);
    const width = target.width * transform.scale;
    const height = target.height * transform.scale;
    commands.push(`${fillCommand(nodeFill(target, theme))} ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
    commands.push(`0.176 0.243 0.314 RG 0.7 w ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re S`);

    const maxChars = isStaff ? 15 : 18;
    const lines = wrapTextLines(target.title, maxChars);
    const size = Math.max(
      4.2,
      Math.min(10, computeAdaptiveFontSize(lines, target.width, target.height, isStaff) * transform.scale * 1.12),
    );
    const lineHeight = size * 1.18;
    const centerY = transform.y(target.y + target.height / 2);
    const startY = centerY + ((lines.length - 1) * lineHeight) / 2 - size * 0.34;
    lines.forEach((line, index) => {
      const textX = transform.x(target.x) - textWidth(line, size) / 2;
      const textY = startY - index * lineHeight;
      commands.push(
        `BT /F2 ${size.toFixed(2)} Tf 0.059 0.09 0.165 rg 1 0 0 1 ${textX.toFixed(2)} ${textY.toFixed(2)} Tm ${pdfLiteral(line)} Tj ET`,
      );
    });
  };

  for (const staff of node.staffChildren) drawBox(staff, true);
  drawBox(node, node.type === 'staff');
  for (const child of node.lineChildren) {
    commands.push(...collectNodeCommands(child, theme, transform));
  }
  return commands;
}

function buildContentStream(
  slice: PageSlice,
  totalPages: number,
  docMeta: DocumentMeta,
  theme: CompanyTheme,
): string {
  const pageNumber = slice.pageNumber;
  const commands: string[] = [
    '1 1 1 rg 0 0 842 595 re f',
    `BT /F2 13 Tf 0.059 0.09 0.165 rg 1 0 0 1 28 558 Tm ${pdfLiteral(docMeta.logo || 'SGC')} Tj ET`,
    `BT /F2 15 Tf 0.059 0.09 0.165 rg 1 0 0 1 300 558 Tm ${pdfLiteral('ORGANIGRAMA SGC')} Tj ET`,
    `BT /F1 8 Tf 0.2 0.25 0.32 rg 1 0 0 1 590 562 Tm ${pdfLiteral(`Versión ${docMeta.version}  |  ${docMeta.date}`)} Tj ET`,
    `BT /F1 8 Tf 0.2 0.25 0.32 rg 1 0 0 1 735 562 Tm ${pdfLiteral(`Página ${pageNumber} de ${totalPages}`)} Tj ET`,
    '0.176 0.243 0.314 RG 0.8 w 28 545 m 814 545 l S',
    `BT /F1 7 Tf 0.35 0.4 0.47 rg 1 0 0 1 28 42 Tm ${pdfLiteral('Editor de Organigrama SGC - documento A4 horizontal generado sin conexión')} Tj ET`,
  ];

  if (pageNumber < totalPages) {
    commands.push(
      `BT /F1 7 Tf 0.35 0.4 0.47 rg 1 0 0 1 330 42 Tm ${pdfLiteral(`Continúa en página ${pageNumber + 1}`)} Tj ET`,
    );
  }
  commands.push(
    `BT /F1 7 Tf 0.35 0.4 0.47 rg 1 0 0 1 640 42 Tm ${pdfLiteral(`Elaborado por: ${docMeta.preparedBy}`)} Tj ET`,
  );

  const layouts = slice.roots.map((root) => computeLayout(root));
  const transforms = buildPageTransforms(layouts);
  layouts.forEach((layout, index) => {
    const transform = transforms[index]!;
    commands.push(...collectConnectorCommands(layout.root, transform));
    commands.push(...collectNodeCommands(layout.root, theme, transform));
  });
  return commands.join('\n');
}

/** Construye un documento PDF 1.4 real, vectorial, multipágina y sin dependencias externas. */
export function buildChartPdf(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  theme: CompanyTheme = DEFAULT_COMPANY_THEME,
): Uint8Array {
  const slices = paginateTree(orgTree);
  const pageCount = slices.length;
  const pageObjectIds = slices.map((_, index) => 5 + index * 2);
  const kids = pageObjectIds.map((id) => `${id} 0 R`).join(' ');

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];

  slices.forEach((slice, index) => {
    const content = buildContentStream(slice, pageCount, docMeta, theme);
    const contentObjectId = 6 + index * 2;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjectId} 0 R >>`,
    );
    objects.push(`<< /Length ${latin1Bytes(content).length} >>\nstream\n${content}\nendstream`);
  });

  let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [0];
  objects.forEach((object, index) => {
    offsets.push(latin1Bytes(pdf).length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = latin1Bytes(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return latin1Bytes(pdf);
}

/** Genera y descarga un PDF A4 horizontal real (no abre el diálogo de impresión). */
export function exportChartToPdf(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  theme?: CompanyTheme,
  filename?: string,
): void {
  const bytes = buildChartPdf(orgTree, docMeta, theme);
  triggerBlobDownload(
    new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }),
    filename ?? `organigrama_sgc_v${getSafeVersionTag(docMeta.version)}.pdf`,
  );
}
