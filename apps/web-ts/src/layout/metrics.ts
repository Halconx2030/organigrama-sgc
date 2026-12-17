import type { OrgNode } from '../domain/index.ts';
import {
  BOX_H,
  BOX_W,
  BUS_OFFSET,
  H_GAP,
  MIN_VIEWBOX_H,
  MIN_VIEWBOX_W,
  STAFF_BOTTOM_MARGIN,
  STAFF_GAP,
  STAFF_H,
  STAFF_TOP_OFFSET,
  STAFF_V_STEP,
  STAFF_W,
  START_LEFT_X,
  START_TOP_Y,
  V_GAP,
} from './constants.ts';

export interface SubtreeMetrics {
  readonly source: OrgNode;
  readonly leftExtent: number;
  readonly rightExtent: number;
  readonly subtreeWidth: number;
  readonly parentRelX: number;
  readonly verticalSpan: number;
  readonly lineChildren: readonly SubtreeMetrics[];
  readonly staffChildren: readonly OrgNode[];
  readonly collapsed: boolean;
  readonly hiddenDescendants: number;
}

export interface LayoutOptions {
  readonly collapsedNodeIds?: ReadonlySet<string>;
}

const EMPTY_COLLAPSED: ReadonlySet<string> = new Set<string>();

export interface PositionedNode {
  readonly id: string;
  readonly title: string;
  readonly style: OrgNode['style'];
  readonly type: OrgNode['type'];
  readonly holder?: string;
  readonly positions?: number;
  readonly vacancies?: number;
  readonly position?: { readonly x: number; readonly y: number };
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly lineChildren: readonly PositionedNode[];
  readonly staffChildren: readonly PositionedNode[];
  readonly collapsed?: boolean;
  readonly hiddenDescendants?: number;
}

export interface ViewBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutResult {
  readonly root: PositionedNode;
  readonly viewBox: ViewBox;
}

/**
 * Cuenta todos los descendientes (línea y staff) de un nodo.
 */
export function countDescendants(node: OrgNode): number {
  return node.children.reduce((total, child) => total + 1 + countDescendants(child), 0);
}

/**
 * Calcula extensiones asimétricas y altura segura para evitar solapamientos
 * con ramas vecinas o cruces sobre tarjetas staff.
 */
export function computeSubtreeMetrics(
  node: OrgNode,
  collapsedNodeIds: ReadonlySet<string> = EMPTY_COLLAPSED,
): SubtreeMetrics {
  const isCollapsed = collapsedNodeIds.has(node.id) && node.children.length > 0;
  const lineRaw = isCollapsed ? [] : node.children.filter((c) => c.type !== 'staff');
  const staffChildren = isCollapsed ? [] : node.children.filter((c) => c.type === 'staff');
  const lineChildren = lineRaw.map((child) => computeSubtreeMetrics(child, collapsedNodeIds));

  const hasStaff = staffChildren.length > 0;
  const selfLeft = BOX_W / 2;
  const selfRight = hasStaff ? Math.max(BOX_W / 2, STAFF_GAP + STAFF_W) : BOX_W / 2;

  let leftExtent = selfLeft;
  let rightExtent = selfRight;
  let subtreeWidth = selfLeft + selfRight;
  let parentRelX = 0;

  if (lineChildren.length > 0) {
    const childrenBlockW =
      lineChildren.reduce((sum, c) => sum + c.subtreeWidth, 0) + (lineChildren.length - 1) * H_GAP;
    const firstChild = lineChildren[0]!;
    const lastChild = lineChildren[lineChildren.length - 1]!;
    const firstRelX = firstChild.leftExtent;
    const lastRelX = childrenBlockW - lastChild.rightExtent;
    parentRelX = (firstRelX + lastRelX) / 2;
    leftExtent = Math.max(selfLeft, parentRelX);
    rightExtent = Math.max(selfRight, childrenBlockW - parentRelX);
    subtreeWidth = leftExtent + rightExtent;
  }

  const staffZoneHeight = hasStaff
    ? STAFF_TOP_OFFSET +
      (staffChildren.length - 1) * STAFF_V_STEP +
      STAFF_H +
      STAFF_BOTTOM_MARGIN +
      BUS_OFFSET
    : 0;
  const verticalSpan = BOX_H + Math.max(V_GAP, staffZoneHeight);

  return {
    source: node,
    leftExtent,
    rightExtent,
    subtreeWidth,
    parentRelX,
    verticalSpan,
    lineChildren,
    staffChildren,
    collapsed: isCollapsed,
    hiddenDescendants: isCollapsed ? countDescendants(node) : 0,
  };
}

/**
 * Asigna coordenadas exactas centrando cada padre respecto a sus hijos de línea.
 */
export function assignCoordinates(
  metrics: SubtreeMetrics,
  leftX = START_LEFT_X,
  topY = START_TOP_Y,
): PositionedNode {
  const autoX = leftX + metrics.leftExtent;
  const autoY = topY;
  const x = metrics.source.position?.x ?? autoX;
  const y = metrics.source.position?.y ?? autoY;

  let cursorX = autoX - metrics.parentRelX;
  const nextTopY = autoY + metrics.verticalSpan;
  const lineChildren = metrics.lineChildren.map((child) => {
    const positioned = assignCoordinates(child, cursorX, nextTopY);
    cursorX += child.subtreeWidth + H_GAP;
    return positioned;
  });

  const staffChildren: PositionedNode[] = metrics.staffChildren.map((staff, idx) => ({
    id: staff.id,
    title: staff.title,
    style: staff.style,
    type: staff.type,
    ...(staff.holder !== undefined ? { holder: staff.holder } : {}),
    ...(staff.positions !== undefined ? { positions: staff.positions } : {}),
    ...(staff.vacancies !== undefined ? { vacancies: staff.vacancies } : {}),
    ...(staff.position !== undefined ? { position: staff.position } : {}),
    x: staff.position?.x ?? autoX + STAFF_GAP + STAFF_W / 2,
    y: staff.position?.y ?? autoY + BOX_H + STAFF_TOP_OFFSET + idx * STAFF_V_STEP,
    width: STAFF_W,
    height: STAFF_H,
    lineChildren: [],
    staffChildren: [],
  }));

  return {
    id: metrics.source.id,
    title: metrics.source.title,
    style: metrics.source.style,
    type: metrics.source.type,
    ...(metrics.source.holder !== undefined ? { holder: metrics.source.holder } : {}),
    ...(metrics.source.positions !== undefined ? { positions: metrics.source.positions } : {}),
    ...(metrics.source.vacancies !== undefined ? { vacancies: metrics.source.vacancies } : {}),
    ...(metrics.source.position !== undefined ? { position: metrics.source.position } : {}),
    x,
    y,
    width: BOX_W,
    height: BOX_H,
    lineChildren,
    staffChildren,
    collapsed: metrics.collapsed,
    hiddenDescendants: metrics.hiddenDescendants,
  };
}

interface BoundsAccumulator {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function scanBounds(node: PositionedNode, acc: BoundsAccumulator): void {
  acc.minX = Math.min(acc.minX, node.x - BOX_W / 2 - 10);
  acc.maxX = Math.max(acc.maxX, node.x + BOX_W / 2 + 10);
  acc.minY = Math.min(acc.minY, node.y - 14);
  acc.maxY = Math.max(acc.maxY, node.y + BOX_H + 14);

  for (const st of node.staffChildren) {
    acc.minX = Math.min(acc.minX, st.x - STAFF_W / 2 - 10);
    acc.maxX = Math.max(acc.maxX, st.x + STAFF_W / 2 + 10);
    acc.minY = Math.min(acc.minY, st.y - 14);
    acc.maxY = Math.max(acc.maxY, st.y + STAFF_H + 14);
  }
  for (const child of node.lineChildren) {
    scanBounds(child, acc);
  }
}

/**
 * Calcula el layout completo y el viewBox ajustado sin recortes.
 */
export function computeLayout(orgTree: OrgNode, options: LayoutOptions = {}): LayoutResult {
  const metrics = computeSubtreeMetrics(orgTree, options.collapsedNodeIds);
  const root = assignCoordinates(metrics, START_LEFT_X, START_TOP_Y);
  const acc: BoundsAccumulator = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  scanBounds(root, acc);
  const vbY = Math.min(0, acc.minY - 10);

  return {
    root,
    viewBox: {
      x: acc.minX - 10,
      y: vbY,
      width: Math.max(MIN_VIEWBOX_W, acc.maxX - acc.minX + 20),
      height: Math.max(MIN_VIEWBOX_H, acc.maxY + 10 - vbY),
    },
  };
}
