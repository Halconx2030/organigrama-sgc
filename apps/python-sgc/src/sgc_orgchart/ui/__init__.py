"""Capa de interfaz NiceGUI 100% offline."""

from .a4_preview import build_a4_document_html
from .inspector_helpers import (
    collect_all_nodes,
    collect_eligible_parents,
    get_sibling_move_state,
)
from .pages import register_pages
from .theme import A4_CSS

__all__ = [
    "A4_CSS",
    "build_a4_document_html",
    "collect_all_nodes",
    "collect_eligible_parents",
    "get_sibling_move_state",
    "register_pages",
]
