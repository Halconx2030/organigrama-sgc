import { DEFAULT_COMPANY_THEME, type CompanyTheme, type OrgNode } from '../domain/index.ts';
import { BOX_H, BUS_OFFSET, H_GAP, STAFF_H, STAFF_W } from './constants.ts';
import {
  computeManualCurve,
  connectorCurveToPath,
  groupHasManualPositions,
} from './connectors.ts';
import { computeLayout, type LayoutResult, type PositionedNode, type ViewBox } from './metrics.ts';
import { computeAdaptiveFontSize, wrapTextLines } from './text-fit.ts';

export interface SvgBuildOptions {
  readonly selectedNodeId?: string | null;
  readonly theme?: CompanyTheme;
  readonly standalone?: boolean;
  readonly collapsedNodeIds?: ReadonlySet<string>;
}

/**
 * Escapa caracteres especiales para inserción segura en XML/SVG.
 */
export function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [255, 255, 255];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function mixHex(colorA: string, colorB: string, weightA: number): string {
  const [r1, g1, b1] = parseHexColor(colorA);
  const [r2, g2, b2] = parseHexColor(colorB);
  const toHex = (a: number, b: number): string =>
    Math.round(a * weightA + b * (1 - weightA))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r1, r2)}${toHex(g1, g2)}${toHex(b1, b2)}`;
}

function buildSvgDefs(theme: CompanyTheme): string {
  const pTop = mixHex(theme.primaryColor, '#ffffff', 0.82);
  const pMid = theme.primaryColor;
  const pBottom = mixHex(theme.primaryColor, '#1e1b4b', 0.88);

  const sTop = mixHex(theme.softColor, '#ffffff', 0.62);
  const sBottom = theme.softColor;

  const hTop = theme.highlightColor;
  const hBottom = mixHex(theme.highlightColor, '#ffffff', 0.86);

  return `<defs>
    <linearGradient id="gradPrimary" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${pTop}" />
      <stop offset="55%" stop-color="${pMid}" />
      <stop offset="100%" stop-color="${pBottom}" />
    </linearGradient>
    <linearGradient id="gradSoft" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${sTop}" />
      <stop offset="100%" stop-color="${sBottom}" />
    </linearGradient>
    <linearGradient id="gradHighlight" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${hTop}" />
      <stop offset="100%" stop-color="${hBottom}" />
    </linearGradient>
    <filter id="nodeShadow" x="-20%" y="-25%" width="140%" height="160%">
      <feDropShadow dx="0" dy="1.4" stdDeviation="1.6" flood-color="#0f172a" flood-opacity="0.16" />
    </filter>
  </defs>
  <style>
    .org-line { stroke: #94a3b8; stroke-width: 1.5; fill: none; stroke-linecap: round; stroke-linejoin: round; }
    .org-label { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; font-weight: 700; fill: #0f172a; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
    .org-subtitle { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; fill: #475569; font-weight: 500; text-anchor: middle; pointer-events: none; }
    .org-subtitle-vacancy { fill: #be123c; font-weight: 700; }
    .org-badge { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; fill: #334155; font-weight: 700; text-anchor: end; pointer-events: none; }
    .node-vacancy .node-rect { stroke: #e11d48; stroke-width: 1.4; }
    .org-collapse-circle { fill: #4f46e5; stroke: #ffffff; stroke-width: 1.5; }
    .org-collapse-text { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; font-weight: 700; fill: #ffffff; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
  </style>`;
}

interface StaffingTexts {
  readonly subtitle: string;
  readonly badge: string;
  readonly isVacancy: boolean;
}

function staffingTexts(node: PositionedNode): StaffingTexts {
  const holder = node.holder?.trim() ?? '';
  const vacancies = node.vacancies ?? 0;
  const isVacancy = vacancies > 0;
  const rawSubtitle = holder || (isVacancy ? 'Vacante' : '');
  const subtitle = rawSubtitle.length > 16 ? `${rawSubtitle.slice(0, 15)}…` : rawSubtitle;
  const badge =
    node.positions === undefined ? '' : `${Math.max(node.positions - vacancies, 0)}/${node.positions}`;
  return { subtitle, badge, isVacancy };
}

interface NodePaint {
  readonly fillUrl: string;
  readonly strokeAttr: string;
}

function resolveNodePaint(node: PositionedNode, highlightColor: string): NodePaint {
  if (node.style === 'soft') {
    return {
      fillUrl: 'url(#gradSoft)',
      strokeAttr: 'stroke="rgba(15,23,42,0.10)" stroke-width="1"',
    };
  }
  if (node.style === 'highlight') {
    return {
      fillUrl: 'url(#gradHighlight)',
      strokeAttr: `stroke="${highlightColor}" stroke-width="1.5"`,
    };
  }
  return {
    fillUrl: 'url(#gradPrimary)',
    strokeAttr: 'stroke="rgba(15,23,42,0.10)" stroke-width="1"',
  };
}

function buildStaffingTags(
  node: PositionedNode,
  x: number,
  y: number,
  staffing: StaffingTexts,
): { readonly subtitleTag: string; readonly badgeTag: string } {
  const subtitleTag = staffing.subtitle
    ? `<text class="${staffing.subtitle === 'Vacante' ? 'org-subtitle org-subtitle-vacancy' : 'org-subtitle'}" x="${node.x - (staffing.badge ? 6 : 0)}" y="${y + node.height - 10}" font-size="5.40px">${escapeXml(staffing.subtitle)}</text>`
    : '';
  const badgeTag = staffing.badge
    ? `<text class="org-badge" x="${x + node.width - 4}" y="${y + node.height - 10}" font-size="5.40px">${escapeXml(staffing.badge)}</text>`
    : '';
  return { subtitleTag, badgeTag };
}

function buildCollapseMarker(
  node: PositionedNode,
  x: number,
  y: number,
  hiddenDescendants: number,
): string {
  if (!node.collapsed || hiddenDescendants <= 0) return '';
  const cx = x + node.width - 2;
  const cy = y + 2;
  return `<g class="org-collapse-marker"><circle class="org-collapse-circle" cx="${cx}" cy="${cy}" r="6.5" /><text class="org-collapse-text" x="${cx}" y="${cy}" font-size="5.40px">+${hiddenDescendants}</text></g>`;
}

function buildNodeAriaLabel(
  node: PositionedNode,
  staffing: StaffingTexts,
  hiddenDescendants: number,
): string {
  const parts = [
    node.title,
    staffing.subtitle,
    staffing.badge ? `${staffing.badge} ocupados` : '',
    node.collapsed && hiddenDescendants > 0 ? `${hiddenDescendants} descendientes ocultos` : '',
    'Flechas para navegar, Enter para editar, Alt+flechas para reordenar',
  ].filter(Boolean);
  return parts.join(' · ');
}

function createNodeBoxSvg(
  node: PositionedNode,
  isStaff: boolean,
  selectedNodeId: string | null,
  highlightColor: string,
): string {
  const x = node.x - node.width / 2;
  const y = node.y;
  const isSelected = selectedNodeId !== null && node.id === selectedNodeId;
  const staffing = staffingTexts(node);
  const hasExtra = Boolean(staffing.subtitle || staffing.badge);
  const { fillUrl, strokeAttr } = resolveNodePaint(node, highlightColor);

  const maxChars = isStaff ? 15 : 18;
  const lines = wrapTextLines(node.title, maxChars);
  const fontSize = computeAdaptiveFontSize(lines, node.width, node.height, isStaff);
  const lineHeight = fontSize + 2.2;
  const totalTextHeight = (lines.length - 1) * lineHeight;
  const startY = y + node.height / 2 - totalTextHeight / 2 - (hasExtra ? 6 : 0);

  const textTags = lines
    .map(
      (line, idx) =>
        `<text class="org-label" x="${node.x}" y="${startY + idx * lineHeight}" font-size="${fontSize.toFixed(2)}px">${escapeXml(line)}</text>`,
    )
    .join('');
  const { subtitleTag, badgeTag } = buildStaffingTags(node, x, y, staffing);

  const accentInset = isStaff ? 8 : 12;
  const accentY = y + 4.5;
  const accentBar = `<rect class="node-accent" x="${x + accentInset}" y="${accentY}" width="${Math.max(node.width - accentInset * 2, 0)}" height="2.6" rx="1.3" ry="1.3" fill="${highlightColor}" opacity="0.9" />`;

  const selectionRing = isSelected
    ? `<rect class="selection-ring" x="${x - 2}" y="${y - 2}" width="${node.width + 4}" height="${node.height + 4}" rx="14" ry="14" fill="none" stroke="#4f46e5" stroke-width="2.5" />`
    : '';

  const hiddenDescendants = node.hiddenDescendants ?? 0;
  const isCollapsed = node.collapsed === true && hiddenDescendants > 0;
  const collapseMarker = buildCollapseMarker(node, x, y, hiddenDescendants);
  const ariaLabel = buildNodeAriaLabel(node, staffing, hiddenDescendants);
  const nodeClasses = [
    'node-group',
    isSelected ? 'node-selected' : '',
    staffing.isVacancy ? 'node-vacancy' : '',
    isCollapsed ? 'node-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `<g class="${nodeClasses}" data-node-id="${escapeXml(node.id)}" tabindex="0" role="button" aria-label="${escapeXml(ariaLabel)}">
    <rect class="node-rect" x="${x}" y="${y}" width="${node.width}" height="${node.height}" rx="11" ry="11" fill="${fillUrl}" ${strokeAttr} filter="url(#nodeShadow)" />
    ${accentBar}
    ${selectionRing}
    ${textTags}${subtitleTag}${badgeTag}${collapseMarker}
  </g>`;
}

interface LayerBuffers {
  lines: string[];
  nodes: string[];
}

function drawNodeRecursive(
  node: PositionedNode,
  buffers: LayerBuffers,
  selectedNodeId: string | null,
  highlightColor: string,
): void {
  const parentBottomY = node.y + BOX_H;
  const manual = groupHasManualPositions(node);

  if (node.lineChildren.length > 0) {
    if (manual) {
      for (const child of node.lineChildren) {
        const curve = computeManualCurve(node, child);
        buffers.lines.push(`<path class="org-line" d="${connectorCurveToPath(curve)}" />`);
      }
    } else {
      const firstChild = node.lineChildren[0]!;
      const lastChild = node.lineChildren[node.lineChildren.length - 1]!;
      const busY = firstChild.y - BUS_OFFSET;
      buffers.lines.push(
        `<line class="org-line" x1="${node.x}" y1="${parentBottomY}" x2="${node.x}" y2="${busY}" />`,
      );
      if (node.lineChildren.length > 1) {
        buffers.lines.push(
          `<line class="org-line" x1="${firstChild.x}" y1="${busY}" x2="${lastChild.x}" y2="${busY}" />`,
        );
      }
      for (const child of node.lineChildren) {
        buffers.lines.push(
          `<line class="org-line" x1="${child.x}" y1="${busY}" x2="${child.x}" y2="${child.y}" />`,
        );
      }
    }
  } else if (node.staffChildren.length > 0 && !manual) {
    const lastStaff = node.staffChildren[node.staffChildren.length - 1]!;
    const endTrunkY = lastStaff.y + STAFF_H / 2;
    buffers.lines.push(
      `<line class="org-line" x1="${node.x}" y1="${parentBottomY}" x2="${node.x}" y2="${endTrunkY}" />`,
    );
  }

  for (const staff of node.staffChildren) {
    if (manual) {
      const curve = computeManualCurve(node, staff);
      buffers.lines.push(`<path class="org-line" d="${connectorCurveToPath(curve)}" />`);
    } else {
      const midY = staff.y + STAFF_H / 2;
      const staffLeftX = staff.x - STAFF_W / 2;
      buffers.lines.push(
        `<line class="org-line" x1="${node.x}" y1="${midY}" x2="${staffLeftX}" y2="${midY}" />`,
      );
    }
    buffers.nodes.push(createNodeBoxSvg(staff, true, selectedNodeId, highlightColor));
  }

  buffers.nodes.push(createNodeBoxSvg(node, false, selectedNodeId, highlightColor));
  for (const child of node.lineChildren) {
    drawNodeRecursive(child, buffers, selectedNodeId, highlightColor);
  }
}

/**
 * Construye el contenido interno y viewBox del SVG interactivo.
 */
export function buildOrgChartSvgParts(
  orgTree: OrgNode,
  options: SvgBuildOptions = {},
): { readonly layout: LayoutResult; readonly innerSvg: string } {
  const collapsedNodeIds = options.standalone ? undefined : options.collapsedNodeIds;
  const layout = computeLayout(orgTree, { collapsedNodeIds });
  const theme = options.theme ?? DEFAULT_COMPANY_THEME;
  const selectedNodeId = options.standalone ? null : (options.selectedNodeId ?? null);
  const highlightStroke =
    theme.highlightColor.toLowerCase() === DEFAULT_COMPANY_THEME.highlightColor
      ? '#4f46e5'
      : theme.highlightColor;

  const buffers: LayerBuffers = { lines: [], nodes: [] };
  drawNodeRecursive(layout.root, buffers, selectedNodeId, highlightStroke);

  const innerSvg = `${buildSvgDefs(theme)}
  <g id="lines-layer">${buffers.lines.join('')}</g>
  <g id="nodes-layer">${buffers.nodes.join('')}</g>`;

  return { layout, innerSvg };
}

export interface PagedSvgParts {
  readonly viewBox: ViewBox;
  readonly innerSvg: string;
}

const EMPTY_PAGE_VIEWBOX: ViewBox = { x: 0, y: 0, width: 900, height: 420 };

/**
 * Construye el SVG interactivo de una página A4 con uno o varios subárboles raíz.
 * Para una página con un único árbol delega en `buildOrgChartSvgParts` para conservar
 * exactamente la salida histórica del editor.
 */
export function buildPagedOrgChartSvgParts(
  roots: readonly OrgNode[],
  options: SvgBuildOptions = {},
): PagedSvgParts {
  if (roots.length === 0) {
    return { viewBox: EMPTY_PAGE_VIEWBOX, innerSvg: '' };
  }
  const firstRoot = roots[0];
  if (roots.length === 1 && firstRoot) {
    const { layout, innerSvg } = buildOrgChartSvgParts(firstRoot, options);
    return { viewBox: layout.viewBox, innerSvg };
  }

  const collapsedNodeIds = options.standalone ? undefined : options.collapsedNodeIds;
  const theme = options.theme ?? DEFAULT_COMPANY_THEME;
  const selectedNodeId = options.standalone ? null : (options.selectedNodeId ?? null);
  const highlightStroke =
    theme.highlightColor.toLowerCase() === DEFAULT_COMPANY_THEME.highlightColor
      ? '#4f46e5'
      : theme.highlightColor;

  const gapBetweenRoots = H_GAP * 4;
  const groups: string[] = [];
  let cursorX = 0;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  roots.forEach((root, index) => {
    const layout = computeLayout(root, { collapsedNodeIds });
    const { x, y, width, height } = layout.viewBox;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y + height);
    const buffers: LayerBuffers = { lines: [], nodes: [] };
    drawNodeRecursive(layout.root, buffers, selectedNodeId, highlightStroke);
    // Alinear cada subárbol por su borde izquierdo del viewBox para apilarlos en fila.
    const translateX = cursorX - x;
    groups.push(
      `<g class="org-page-root" data-page-root="${index + 1}" transform="translate(${translateX} 0)">` +
        `<g class="lines-layer">${buffers.lines.join('')}</g>` +
        `<g class="nodes-layer">${buffers.nodes.join('')}</g>` +
        `</g>`,
    );
    cursorX += width + gapBetweenRoots;
  });

  const totalWidth = Math.max(cursorX - gapBetweenRoots, 1);
  const totalHeight = Math.max(Number.isFinite(maxY - minY) ? maxY - minY : 0, 1);
  const safeMinY = Number.isFinite(minY) ? minY : 0;
  return {
    viewBox: {
      x: 0,
      y: Number(safeMinY.toFixed(2)),
      width: Number(totalWidth.toFixed(2)),
      height: Number(totalHeight.toFixed(2)),
    },
    innerSvg: `${buildSvgDefs(theme)}\n${groups.join('\n')}`,
  };
}

/**
 * Construye un documento XML SVG autónomo sin anillo de selección y con fondo blanco sólido.
 */
export function buildStandaloneSvg(
  orgTree: OrgNode,
  options: Omit<SvgBuildOptions, 'standalone' | 'selectedNodeId'> = {},
): { readonly svg: string; readonly layout: LayoutResult } {
  const { layout, innerSvg } = buildOrgChartSvgParts(orgTree, {
    ...options,
    standalone: true,
    selectedNodeId: null,
  });
  const { x, y, width, height } = layout.viewBox;
  const wRound = Math.round(width);
  const hRound = Math.round(height);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${wRound}" height="${hRound}">
  <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#ffffff" />
  ${innerSvg}
</svg>`;

  return { svg, layout };
}
