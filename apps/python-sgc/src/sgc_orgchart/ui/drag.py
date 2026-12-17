"""Arrastre libre de cargos en el SVG con reasignación mediante Shift."""

from __future__ import annotations

import json
import math
from collections.abc import Callable
from typing import Any

from nicegui import events

from sgc_orgchart.application.services import OrgChartWorkspaceService

DRAG_NODE_SCRIPT = """
<script>
(function() {
  let dragState = null;
  let suppressClick = false;

  function parseViewBox(svg) {
    const raw = svg.getAttribute('viewBox') || '';
    const parts = raw.trim().split(/[\\s,]+/).map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
    if (parts[2] <= 0 || parts[3] <= 0) return null;
    return { width: parts[2], height: parts[3] };
  }

  function clientDeltaToSvg(svg, dx, dy) {
    const vb = parseViewBox(svg);
    const rect = svg.getBoundingClientRect();
    if (!vb || rect.width <= 0 || rect.height <= 0) return { x: dx, y: dy };
    const scale = Math.max(vb.width / rect.width, vb.height / rect.height);
    if (!Number.isFinite(scale) || scale <= 0) return { x: dx, y: dy };
    return { x: dx * scale, y: dy * scale };
  }

  function findGroup(svg, nodeId) {
    const groups = svg.querySelectorAll('.node-group');
    for (const group of groups) {
      if (group.getAttribute('data-node-id') === nodeId) return group;
    }
    return null;
  }

  function readNodeRect(group) {
    const rect = group.querySelector('.node-rect');
    if (!rect) return null;
    const left = Number(rect.getAttribute('x'));
    const top = Number(rect.getAttribute('y'));
    const width = Number(rect.getAttribute('width'));
    const height = Number(rect.getAttribute('height'));
    if (![left, top, width, height].every((v) => Number.isFinite(v))) return null;
    return { left: left, top: top, width: width, height: height };
  }

  function ensureGhost() {
    let ghost = document.getElementById('sgcDragGhost');
    if (!ghost) {
      ghost = document.createElement('div');
      ghost.id = 'sgcDragGhost';
      ghost.className = 'sgc-drag-ghost';
      ghost.style.position = 'fixed';
      ghost.style.zIndex = '9999';
      ghost.style.pointerEvents = 'none';
      ghost.style.display = 'none';
      ghost.style.padding = '4px 8px';
      ghost.style.borderRadius = '6px';
      ghost.style.background = '#0f172a';
      ghost.style.color = '#ffffff';
      ghost.style.fontSize = '12px';
      ghost.style.fontWeight = '600';
      ghost.style.whiteSpace = 'nowrap';
      document.body.appendChild(ghost);
    }
    return ghost;
  }

  function clearDropTargets(svg) {
    svg.querySelectorAll('.node-drop-target').forEach((el) => {
      el.classList.remove('node-drop-target');
    });
  }

  function clearPreview(svg) {
    svg.querySelectorAll('.node-dragging, .node-drop-target').forEach((el) => {
      el.classList.remove('node-dragging', 'node-drop-target');
      el.removeAttribute('transform');
    });
    const ghost = document.getElementById('sgcDragGhost');
    if (ghost) ghost.style.display = 'none';
  }

  function activateIfMoved(event) {
    const state = dragState;
    if (state.active) return true;
    if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) < 8) return false;
    state.active = true;
    const group = findGroup(state.svg, state.nodeId);
    if (group) group.classList.add('node-dragging');
    const ghost = ensureGhost();
    const title = group ? (group.getAttribute('aria-label') || '').split(' · ')[0] : '';
    ghost.textContent = (title || 'Moviendo cargo') + ' · Shift para reasignar';
    ghost.style.display = 'block';
    return true;
  }

  function updatePreview(event) {
    const state = dragState;
    const svg = state.svg;
    const group = findGroup(svg, state.nodeId);
    if (group && !state.shiftActive) {
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      const delta = clientDeltaToSvg(svg, dx, dy);
      group.setAttribute('transform', 'translate(' + delta.x + ' ' + delta.y + ')');
    } else if (group) {
      group.removeAttribute('transform');
    }
    const ghost = document.getElementById('sgcDragGhost');
    if (ghost) {
      ghost.style.left = (event.clientX + 12) + 'px';
      ghost.style.top = (event.clientY + 12) + 'px';
    }
  }

  function resolveDropTarget(event) {
    const state = dragState;
    const svg = state.svg;
    clearDropTargets(svg);
    state.targetId = null;
    if (!event.shiftKey) return;
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const targetGroup = element && element.closest ? element.closest('#orgSvg .node-group') : null;
    const candidateId = targetGroup ? targetGroup.getAttribute('data-node-id') : null;
    if (!candidateId || candidateId === state.nodeId) return;
    targetGroup.classList.add('node-drop-target');
    state.targetId = candidateId;
  }

  function emitDrag(payload) {
    if (typeof emitEvent === 'function') {
      emitEvent('sgc_drag_node', JSON.stringify(payload));
    }
  }

  document.addEventListener('click', (event) => {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (!target || !target.closest) return;
    const group = target.closest('#orgSvg .node-group');
    if (!group) return;
    const svg = document.getElementById('orgSvg');
    const nodeId = group.getAttribute('data-node-id');
    if (!svg || !nodeId) return;
    const box = readNodeRect(group);
    if (!box) return;
    dragState = {
      svg: svg,
      nodeId: nodeId,
      startX: event.clientX,
      startY: event.clientY,
      initialCenterX: box.left + box.width / 2,
      initialTopY: box.top,
      active: false,
      shiftActive: event.shiftKey,
      targetId: null,
    };
  });

  window.addEventListener('pointermove', (event) => {
    if (!dragState) return;
    if (!activateIfMoved(event)) return;
    dragState.shiftActive = event.shiftKey;
    updatePreview(event);
    resolveDropTarget(event);
  });

  function finishDrag(event) {
    if (!dragState) return;
    const state = dragState;
    dragState = null;
    if (!state.active) return;
    suppressClick = true;
    const svg = document.getElementById('orgSvg') || state.svg;
    if (state.shiftActive || event.shiftKey) {
      clearPreview(svg);
      if (event.type === 'pointerup' && event.shiftKey && state.targetId) {
        emitDrag({ action: 'reparent', nodeId: state.nodeId, targetId: state.targetId });
      }
      return;
    }
    clearPreview(svg);
    if (event.type !== 'pointerup') return;
    const delta = clientDeltaToSvg(svg, event.clientX - state.startX, event.clientY - state.startY);
    emitDrag({
      action: 'move',
      nodeId: state.nodeId,
      x: state.initialCenterX + delta.x,
      y: state.initialTopY + delta.y,
    });
  }

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
})();
</script>
"""


def _is_finite_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _parse_drag_payload(raw: object) -> dict[str, Any] | None:
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (ValueError, TypeError):
            return None
    if not isinstance(raw, dict):
        return None
    return raw


def _validate_drag_payload(payload: dict[str, Any]) -> str | None:
    """Valida la forma del payload y devuelve la acción o None si es inválido."""
    action = payload.get("action")
    node_id = payload.get("nodeId")
    if not isinstance(node_id, str) or not node_id:
        return None
    if action == "reparent":
        target_id = payload.get("targetId")
        if not isinstance(target_id, str) or not target_id or target_id == node_id:
            return None
        return "reparent"
    if action == "move":
        if not _is_finite_number(payload.get("x")) or not _is_finite_number(payload.get("y")):
            return None
        return "move"
    return None


def apply_drag_payload(
    service: OrgChartWorkspaceService,
    payload: object,
) -> str | None:
    """Aplica un evento de arrastre validado; devuelve un mensaje o None."""
    if not isinstance(payload, dict):
        return None
    action = _validate_drag_payload(payload)
    if action is None:
        return None
    node_id = str(payload["nodeId"])
    if action == "reparent":
        service.reparent(node_id, str(payload["targetId"]))
        return "Cargo reasignado"
    service.move_node_position(node_id, float(payload["x"]), float(payload["y"]))
    return None


def on_svg_drag_node(
    e: events.GenericEventArguments,
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
    notify: Callable[[str], None],
) -> None:
    """Procesa el evento emitido por el script de arrastre del SVG."""
    payload = _parse_drag_payload(e.args)
    if payload is None or _validate_drag_payload(payload) is None:
        return

    from sgc_orgchart.ui.views.actions import _run_refresh

    result: dict[str, str | None] = {"message": None}

    def _apply() -> bool:
        result["message"] = apply_drag_payload(service, payload)
        return True

    if _run_refresh(_apply, on_refresh) and result["message"]:
        notify(result["message"])
