import type { PositionedNode } from './metrics.ts';

export interface ConnectorBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ConnectorPoint {
  readonly x: number;
  readonly y: number;
}

export interface ConnectorCurve {
  readonly start: ConnectorPoint;
  readonly c1: ConnectorPoint;
  readonly c2: ConnectorPoint;
  readonly end: ConnectorPoint;
}

/**
 * Indica si el grupo del nodo requiere conectores flexibles por haber posiciones manuales.
 */
export function groupHasManualPositions(node: PositionedNode): boolean {
  if (node.position !== undefined) return true;
  if (node.staffChildren.some((staff) => staff.position !== undefined)) return true;
  return node.lineChildren.some((child) => child.position !== undefined);
}

const VERTICAL_LEVEL_GAP_MIN = 8;
const HORIZONTAL_GAP_MIN = 8;

/**
 * Calcula una curva Bézier cúbica entre dos cajas.
 * - Si el destino está en un nivel distinto (debajo o encima), conecta centro inferior → centro superior
 *   (o superior → inferior), como en un organigrama jerárquico, aunque esté desplazado lateralmente.
 * - Solo une los laterales cuando ambas cajas comparten nivel vertical.
 */
export function computeManualCurve(source: ConnectorBox, target: ConnectorBox): ConnectorCurve {
  const sourceCx = source.x;
  const sourceCy = source.y + source.height / 2;
  const targetCx = target.x;
  const targetCy = target.y + target.height / 2;
  const dx = targetCx - sourceCx;
  const dy = targetCy - sourceCy;

  const gapBelow = target.y - (source.y + source.height);
  const gapAbove = source.y - (target.y + target.height);

  if (gapBelow >= VERTICAL_LEVEL_GAP_MIN) {
    const start = { x: sourceCx, y: source.y + source.height };
    const end = { x: targetCx, y: target.y };
    const k = Math.abs(end.y - start.y) * 0.5;
    return {
      start,
      c1: { x: start.x, y: start.y + k },
      c2: { x: end.x, y: end.y - k },
      end,
    };
  }

  if (gapAbove >= VERTICAL_LEVEL_GAP_MIN) {
    const start = { x: sourceCx, y: source.y };
    const end = { x: targetCx, y: target.y + target.height };
    const k = Math.abs(end.y - start.y) * 0.5;
    return {
      start,
      c1: { x: start.x, y: start.y - k },
      c2: { x: end.x, y: end.y + k },
      end,
    };
  }

  const horizontalGap = Math.abs(dx) - (source.width + target.width) / 2;
  const useHorizontal = horizontalGap > HORIZONTAL_GAP_MIN;

  if (useHorizontal) {
    // Control proporcional al hueco real entre bordes para evitar curvas que se pasan de largo.
    const k = Math.max(16, horizontalGap * 0.5);
    if (dx >= 0) {
      const start = { x: source.x + source.width / 2, y: sourceCy };
      const end = { x: target.x - target.width / 2, y: targetCy };
      return {
        start,
        c1: { x: start.x + k, y: start.y },
        c2: { x: end.x - k, y: end.y },
        end,
      };
    }
    const start = { x: source.x - source.width / 2, y: sourceCy };
    const end = { x: target.x + target.width / 2, y: targetCy };
    return {
      start,
      c1: { x: start.x - k, y: start.y },
      c2: { x: end.x + k, y: end.y },
      end,
    };
  }

  if (dy >= 0) {
    const start = { x: sourceCx, y: source.y + source.height };
    const end = { x: targetCx, y: target.y };
    const k = Math.max(12, Math.abs(end.y - start.y) * 0.5);
    return {
      start,
      c1: { x: start.x, y: start.y + k },
      c2: { x: end.x, y: end.y - k },
      end,
    };
  }
  const start = { x: sourceCx, y: source.y };
  const end = { x: targetCx, y: target.y + target.height };
  const k = Math.max(12, Math.abs(end.y - start.y) * 0.5);
  return {
    start,
    c1: { x: start.x, y: start.y - k },
    c2: { x: end.x, y: end.y + k },
    end,
  };
}

function formatCoord(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return (Object.is(rounded, -0) ? 0 : rounded).toFixed(2);
}

/**
 * Serializa una curva como atributo `d` de un `<path>` SVG.
 */
export function connectorCurveToPath(curve: ConnectorCurve): string {
  return `M ${formatCoord(curve.start.x)} ${formatCoord(curve.start.y)} C ${formatCoord(curve.c1.x)} ${formatCoord(curve.c1.y)} ${formatCoord(curve.c2.x)} ${formatCoord(curve.c2.y)} ${formatCoord(curve.end.x)} ${formatCoord(curve.end.y)}`;
}
