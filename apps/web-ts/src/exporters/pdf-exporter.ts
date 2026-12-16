import { DEFAULT_COMPANY_THEME, type CompanyTheme, type DocumentMeta, type OrgNode } from '../domain/index.ts';
import {
  BUS_OFFSET,
  STAFF_H,
  computeAdaptiveFontSize,
  computeLayout,
  wrapTextLines,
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

function buildTreeTransform(layoutWidth: number, layoutHeight: number): TreeTransform {
  const availableWidth = TREE_RIGHT - TREE_LEFT;
  const availableHeight = TREE_TOP - TREE_BOTTOM;
  const scale = Math.min(availableWidth / Math.max(layoutWidth, 1), availableHeight / Math.max(layoutHeight, 1));
  const offsetX = TREE_LEFT + (availableWidth - layoutWidth * scale) / 2;
  return {
    x: (value: number) => offsetX + value * scale,
    y: (value: number) => TREE_TOP - value * scale,
    scale,
  };
}

function nodeFill(node: PositionedNode, theme: CompanyTheme): RgbColor {
  if (node.style === 'soft') return hexToRgb(theme.softColor);
  if (node.style === 'highlight') return hexToRgb(theme.highlightColor);
  return hexToRgb(theme.primaryColor);
}

function collectConnectorCommands(node: PositionedNode, transform: TreeTransform): string[] {
  const commands: string[] = [];
  const stroke = '0.118 0.161 0.231 RG 0.9 w';
  const parentX = transform.x(node.x);
  const parentBottom = transform.y(node.y + node.height);

  if (node.lineChildren.length > 0) {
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
  } else if (node.staffChildren.length > 0) {
    const lastStaff = node.staffChildren[node.staffChildren.length - 1]!;
    const trunkEnd = transform.y(lastStaff.y + STAFF_H / 2);
    commands.push(`${stroke} ${parentX} ${parentBottom} m ${parentX} ${trunkEnd} l S`);
  }

  for (const staff of node.staffChildren) {
    const midY = transform.y(staff.y + STAFF_H / 2);
    commands.push(
      `${stroke} ${parentX} ${midY} m ${transform.x(staff.x - staff.width / 2)} ${midY} l S`,
    );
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

function buildContentStream(orgTree: OrgNode, docMeta: DocumentMeta, theme: CompanyTheme): string {
  const layout = computeLayout(orgTree);
  const transform = buildTreeTransform(layout.viewBox.width, layout.viewBox.height);
  const commands: string[] = [
    '1 1 1 rg 0 0 842 595 re f',
    `BT /F2 13 Tf 0.059 0.09 0.165 rg 1 0 0 1 28 558 Tm ${pdfLiteral(docMeta.logo || 'SGC')} Tj ET`,
    `BT /F2 15 Tf 0.059 0.09 0.165 rg 1 0 0 1 300 558 Tm ${pdfLiteral('ORGANIGRAMA SGC')} Tj ET`,
    `BT /F1 8 Tf 0.2 0.25 0.32 rg 1 0 0 1 660 562 Tm ${pdfLiteral(`Versión ${docMeta.version}  |  ${docMeta.date}`)} Tj ET`,
    '0.176 0.243 0.314 RG 0.8 w 28 545 m 814 545 l S',
    `BT /F1 7 Tf 0.35 0.4 0.47 rg 1 0 0 1 28 42 Tm ${pdfLiteral('Editor de Organigrama SGC - documento A4 horizontal generado sin conexión')} Tj ET`,
    `BT /F1 7 Tf 0.35 0.4 0.47 rg 1 0 0 1 640 42 Tm ${pdfLiteral(`Elaborado por: ${docMeta.preparedBy}`)} Tj ET`,
  ];
  commands.push(...collectConnectorCommands(layout.root, transform));
  commands.push(...collectNodeCommands(layout.root, theme, transform));
  return commands.join('\n');
}

/** Construye un documento PDF 1.4 real, vectorial y sin dependencias externas. */
export function buildChartPdf(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  theme: CompanyTheme = DEFAULT_COMPANY_THEME,
): Uint8Array {
  const content = buildContentStream(orgTree, docMeta, theme);
  const contentLength = latin1Bytes(content).length;
  const objects: readonly string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${contentLength} >>\nstream\n${content}\nendstream`,
  ];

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
