"""Cálculo de conectores flexibles para nodos con posiciones manuales."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


class BoxLike(Protocol):
    """Cualquier caja con centro X, borde superior Y y dimensiones."""

    @property
    def x(self) -> float: ...

    @property
    def y(self) -> float: ...

    @property
    def width(self) -> float: ...

    @property
    def height(self) -> float: ...


@dataclass(frozen=True)
class ConnectorPoint:
    """Punto absoluto de una curva de conexión."""

    x: float
    y: float


@dataclass(frozen=True)
class ConnectorCurve:
    """Curva Bézier cúbica entre un cargo padre y un dependiente."""

    start: ConnectorPoint
    c1: ConnectorPoint
    c2: ConnectorPoint
    end: ConnectorPoint


def group_has_manual_positions(node: BoxLike) -> bool:
    """Indica si el nodo o sus hijos directos tienen posición manual."""
    from sgc_orgchart.layout.metrics import PositionedNode

    if not isinstance(node, PositionedNode):
        return False
    if node.position is not None:
        return True
    if any(staff.position is not None for staff in node.staff_children):
        return True
    return any(child.position is not None for child in node.line_children)


def compute_manual_curve(source: BoxLike, target: BoxLike) -> ConnectorCurve:
    """Calcula una curva Bézier cúbica conectando los lados más cercanos de ambas cajas."""
    source_cx = source.x
    source_cy = source.y + source.height / 2.0
    target_cx = target.x
    target_cy = target.y + target.height / 2.0
    dx = target_cx - source_cx
    dy = target_cy - source_cy
    horizontal_gap = abs(dx) - (source.width + target.width) / 2.0
    use_horizontal = horizontal_gap > 8.0 and abs(dx) >= abs(dy)

    if use_horizontal:
        k = max(24.0, abs(dx) * 0.5)
        if dx >= 0:
            start = ConnectorPoint(source.x + source.width / 2.0, source_cy)
            end = ConnectorPoint(target.x - target.width / 2.0, target_cy)
            return ConnectorCurve(
                start=start,
                c1=ConnectorPoint(start.x + k, start.y),
                c2=ConnectorPoint(end.x - k, end.y),
                end=end,
            )
        start = ConnectorPoint(source.x - source.width / 2.0, source_cy)
        end = ConnectorPoint(target.x + target.width / 2.0, target_cy)
        return ConnectorCurve(
            start=start,
            c1=ConnectorPoint(start.x - k, start.y),
            c2=ConnectorPoint(end.x + k, end.y),
            end=end,
        )

    if dy >= 0:
        start = ConnectorPoint(source_cx, source.y + source.height)
        end = ConnectorPoint(target_cx, target.y)
        k = max(24.0, abs(end.y - start.y) * 0.5)
        return ConnectorCurve(
            start=start,
            c1=ConnectorPoint(start.x, start.y + k),
            c2=ConnectorPoint(end.x, end.y - k),
            end=end,
        )
    start = ConnectorPoint(source_cx, source.y)
    end = ConnectorPoint(target_cx, target.y + target.height)
    k = max(24.0, abs(end.y - start.y) * 0.5)
    return ConnectorCurve(
        start=start,
        c1=ConnectorPoint(start.x, start.y - k),
        c2=ConnectorPoint(end.x, end.y + k),
        end=end,
    )


def _format_coord(value: float) -> str:
    rounded = round(value, 2)
    return f"{0.0 if rounded == 0 else rounded:.2f}"


def connector_curve_to_path(curve: ConnectorCurve) -> str:
    """Serializa una curva como atributo `d` de un elemento `<path>` SVG."""
    return (
        f"M {_format_coord(curve.start.x)} {_format_coord(curve.start.y)} "
        f"C {_format_coord(curve.c1.x)} {_format_coord(curve.c1.y)} "
        f"{_format_coord(curve.c2.x)} {_format_coord(curve.c2.y)} "
        f"{_format_coord(curve.end.x)} {_format_coord(curve.end.y)}"
    )
