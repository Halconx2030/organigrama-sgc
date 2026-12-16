"""Vistas modulares de la interfaz NiceGUI."""

from __future__ import annotations

from .actions import _run_refresh
from .dialogs import (
    _add_version_draft,
    _open_company_dialog,
    _open_confirm_dialog,
    _open_meta_dialog,
    _open_rename_chart_dialog,
)
from .header import (
    _render_context_selectors,
    _render_header_actions,
    _request_delete_chart,
)
from .inspector import (
    _on_svg_node_click,
    _render_hierarchy_controls,
    _render_inspector_content,
)
from .uploads import (
    ALLOWED_UPLOAD_SUFFIXES,
    MAX_EXCEL_UPLOAD_BYTES,
    MAX_JSON_UPLOAD_BYTES,
    _handle_upload,
)

__all__ = [
    "ALLOWED_UPLOAD_SUFFIXES",
    "MAX_EXCEL_UPLOAD_BYTES",
    "MAX_JSON_UPLOAD_BYTES",
    "_add_version_draft",
    "_handle_upload",
    "_on_svg_node_click",
    "_open_company_dialog",
    "_open_confirm_dialog",
    "_open_meta_dialog",
    "_open_rename_chart_dialog",
    "_render_context_selectors",
    "_render_header_actions",
    "_render_hierarchy_controls",
    "_render_inspector_content",
    "_request_delete_chart",
    "_run_refresh",
]
