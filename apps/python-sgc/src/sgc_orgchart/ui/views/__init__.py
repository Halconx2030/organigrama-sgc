"""Vistas modulares de la interfaz NiceGUI."""

from __future__ import annotations

from .actions import _run_refresh
from .backups import _open_backups_dialog
from .dialogs import (
    _add_version_draft,
    _open_company_dialog,
    _open_confirm_dialog,
    _open_meta_dialog,
    _open_new_chart_dialog,
    _open_rename_chart_dialog,
)
from .header import (
    SAVE_STATUS_LABELS,
    _render_context_selectors,
    _render_header_actions,
    _render_save_status,
    _request_delete_chart,
    _update_save_status,
    save_status_text,
)
from .inspector import (
    _on_svg_node_click,
    _on_svg_toggle_collapse,
    _render_hierarchy_controls,
    _render_inspector_content,
)
from .review import _open_review_dialog
from .revisions import _open_revisions_dialog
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
    "SAVE_STATUS_LABELS",
    "_add_version_draft",
    "_handle_upload",
    "_on_svg_node_click",
    "_on_svg_toggle_collapse",
    "_open_backups_dialog",
    "_open_company_dialog",
    "_open_confirm_dialog",
    "_open_meta_dialog",
    "_open_new_chart_dialog",
    "_open_rename_chart_dialog",
    "_open_revisions_dialog",
    "_open_review_dialog",
    "_render_context_selectors",
    "_render_header_actions",
    "_render_hierarchy_controls",
    "_render_inspector_content",
    "_render_save_status",
    "_request_delete_chart",
    "_run_refresh",
    "_update_save_status",
    "save_status_text",
]
