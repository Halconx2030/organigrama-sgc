"""Gestor de historial Deshacer/Rehacer (máximo 40 pasos) aislado por organigrama."""

from __future__ import annotations

from dataclasses import dataclass, field

from sgc_orgchart.domain.models import DocumentMeta, OrgNode

MAX_UNDO_HISTORY = 40


@dataclass(frozen=True)
class HistorySnapshot:
    """Instantánea inmutable de un organigrama."""

    org_tree: OrgNode
    doc_meta: DocumentMeta
    selected_node_id: str


@dataclass
class _ChartStacks:
    undo_stack: list[HistorySnapshot] = field(default_factory=list)
    redo_stack: list[HistorySnapshot] = field(default_factory=list)


class HistoryManager:
    """Administra pilas de Undo/Redo independientes por chart_id."""

    def __init__(self) -> None:
        self._stacks: dict[str, _ChartStacks] = {}

    def _get_stacks(self, chart_id: str) -> _ChartStacks:
        if chart_id not in self._stacks:
            self._stacks[chart_id] = _ChartStacks()
        return self._stacks[chart_id]

    def can_undo(self, chart_id: str) -> bool:
        """Indica si existen cambios previos por deshacer."""
        return len(self._get_stacks(chart_id).undo_stack) > 0

    def can_redo(self, chart_id: str) -> bool:
        """Indica si existen cambios deshechos por rehacer."""
        return len(self._get_stacks(chart_id).redo_stack) > 0

    def push_snapshot(self, chart_id: str, snapshot: HistorySnapshot) -> None:
        """Registra una instantánea antes de aplicar una mutación."""
        stacks = self._get_stacks(chart_id)
        stacks.undo_stack.append(snapshot)
        if len(stacks.undo_stack) > MAX_UNDO_HISTORY:
            stacks.undo_stack.pop(0)
        stacks.redo_stack.clear()

    def undo(self, chart_id: str, current: HistorySnapshot) -> HistorySnapshot | None:
        """Revierte al estado inmediatamente anterior si existe."""
        stacks = self._get_stacks(chart_id)
        if not stacks.undo_stack:
            return None
        previous = stacks.undo_stack.pop()
        stacks.redo_stack.append(current)
        return previous

    def redo(self, chart_id: str, current: HistorySnapshot) -> HistorySnapshot | None:
        """Reaplica el último cambio deshecho si existe."""
        stacks = self._get_stacks(chart_id)
        if not stacks.redo_stack:
            return None
        next_snap = stacks.redo_stack.pop()
        stacks.undo_stack.append(current)
        return next_snap

    def clear_chart(self, chart_id: str) -> None:
        """Elimina el historial de un organigrama borrado."""
        self._stacks.pop(chart_id, None)

    def clear_all(self) -> None:
        """Elimina todo el historial tras reemplazar el workspace completo."""
        self._stacks.clear()
