import { DEFAULT_COMPANY_THEME, type CompanyTheme, type OrgNode } from '../domain/index.ts';
import { BOX_H, BUS_OFFSET, STAFF_H, STAFF_W } from './constants.ts';
import { computeLayout, type LayoutResult, type PositionedNode } from './metrics.ts';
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

function buildSvgDefs(theme: CompanyTheme): string {
  const isDefault =
    theme.primaryColor.toLowerCase() === DEFAULT_COMPANY_THEME.primaryColor &&
    theme.highlightColor.toLowerCase() === DEFAULT_COMPANY_THEME.highlightColor &&
    theme.softColor.toLowerCase() === DEFAULT_COMPANY_THEME.softColor;

  const pStart = isDefault ? '#c7f9e5' : '#e0f2fe';
  const pMid = theme.primaryColor;
  const pEnd = isDefault ? '#8ab8fc' : theme.primaryColor;

  const sStart = isDefault ? '#d5f7ea' : '#f1f5f9';
  const sEnd = theme.softColor;

  const hStart = isDefault ? '#a7f3d0' : '#dbeafe';
  const hMid = isDefault ? '#93c5fd' : theme.primaryColor;
  const hEnd = theme.highlightColor;

  return `<defs>
    <linearGradient id="gradPrimary" x1="0%" y1="50%" x2="100%" y2="50%">
      <stop offset="0%" stop-color="${pStart}" />
      <stop offset="50%" stop-color="${pMid}" />
      <stop offset="100%" stop-color="${pEnd}" />
    </linearGradient>
    <linearGradient id="gradSoft" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${sStart}" />
      <stop offset="100%" stop-color="${sEnd}" />
    </linearGradient>
    <linearGradient id="gradHighlight" x1="0%" y1="50%" x2="100%" y2="50%">
      <stop offset="0%" stop-color="${hStart}" />
      <stop offset="50%" stop-color="${hMid}" />
      <stop offset="100%" stop-color="${hEnd}" />
    </linearGradient>
  </defs>
  <style>
    .org-line { stroke: #1e293b; stroke-width: 1.5; fill: none; stroke-linecap: round; }
    .org-label { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; font-weight: 700; fill: #0f172a; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
    .org-subtitle { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; fill: #334155; font-weight: 500; text-anchor: middle; pointer-events: none; }
    .org-subtitle-vacancy { fill: #b91c1c; font-weight: 700; }
    .org-badge { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; fill: #0f172a; font-weight: 700; text-anchor: end; pointer-events: none; }
    .node-vacancy .node-rect { stroke: #b91c1c; stroke-width: 1.2; }
    .org-collapse-circle { fill: #0369a1; stroke: #ffffff; stroke-width: 1; }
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
  if (node.style === 'soft') return { fillUrl: 'url(#gradSoft)', strokeAttr: '' };
  if (node.style === 'highlight') {
    return {
      fillUrl: 'url(#gradHighlight)',
      strokeAttr: `stroke="${highlightColor}" stroke-width="1.5"`,
    };
  }
  return { fillUrl: 'url(#gradPrimary)', strokeAttr: '' };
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

  const selectionRing = isSelected
    ? `<rect class="selection-ring" x="${x - 2}" y="${y - 2}" width="${node.width + 4}" height="${node.height + 4}" rx="8" ry="8" fill="none" stroke="#0369a1" stroke-width="2.5" />`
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
    <rect class="node-rect" x="${x}" y="${y}" width="${node.width}" height="${node.height}" rx="6" ry="6" fill="${fillUrl}" ${strokeAttr} />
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

  if (node.lineChildren.length > 0) {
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
  } else if (node.staffChildren.length > 0) {
    const lastStaff = node.staffChildren[node.staffChildren.length - 1]!;
    const endTrunkY = lastStaff.y + STAFF_H / 2;
    buffers.lines.push(
      `<line class="org-line" x1="${node.x}" y1="${parentBottomY}" x2="${node.x}" y2="${endTrunkY}" />`,
    );
  }

  for (const staff of node.staffChildren) {
    const midY = staff.y + STAFF_H / 2;
    const staffLeftX = staff.x - STAFF_W / 2;
    buffers.lines.push(
      `<line class="org-line" x1="${node.x}" y1="${midY}" x2="${staffLeftX}" y2="${midY}" />`,
    );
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
      ? '#0284c7'
      : theme.highlightColor;

  const buffers: LayerBuffers = { lines: [], nodes: [] };
  drawNodeRecursive(layout.root, buffers, selectedNodeId, highlightStroke);

  const innerSvg = `${buildSvgDefs(theme)}
  <g id="lines-layer">${buffers.lines.join('')}</g>
  <g id="nodes-layer">${buffers.nodes.join('')}</g>`;

  return { layout, innerSvg };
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
