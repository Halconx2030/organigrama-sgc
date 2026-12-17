"""Onboarding descartable y estado vacío del organigrama."""

from __future__ import annotations

import logging

from nicegui import app, ui

from sgc_orgchart.domain.models import OrgNode

logger = logging.getLogger(__name__)

ONBOARDING_STORAGE_KEY = "sgc_onboarding_dismissed"

EMPTY_STATE_TEXT = "Aún no hay cargos. Crea el primer cargo para comenzar."


def get_onboarding_dismissed() -> bool:
    """Lee el descarte del onboarding con respaldo para entornos de prueba."""
    try:
        return bool(app.storage.user.get(ONBOARDING_STORAGE_KEY, False))
    except Exception:  # noqa: BLE001 - sin storage_secret en simulación
        pass
    try:
        return bool(app.storage.client.get(ONBOARDING_STORAGE_KEY, False))
    except Exception:  # noqa: BLE001 - fuera de contexto de cliente
        return False


def set_onboarding_dismissed() -> None:
    """Persiste el descarte del onboarding en storage de usuario/cliente."""
    try:
        app.storage.user[ONBOARDING_STORAGE_KEY] = True
    except Exception:  # noqa: BLE001 - sin storage_secret en simulación
        logger.debug("Storage de usuario no disponible; usando storage de cliente")
    try:
        app.storage.client[ONBOARDING_STORAGE_KEY] = True
    except Exception:  # noqa: BLE001 - fuera de contexto de cliente
        pass


def is_empty_tree(tree: OrgNode) -> bool:
    """Indica si la raíz del organigrama no tiene cargos hijos."""
    return len(tree.children) == 0


def render_onboarding_card() -> ui.card | None:
    """Muestra una tarjeta inicial de pasos descartable y persistente."""
    if get_onboarding_dismissed():
        return None

    with ui.card().props(
        'id=onboardingCard role=region aria-label="Guía de inicio"'
    ).classes(
        "no-print w-full max-w-xl bg-white border border-slate-300 shadow-sm p-3 gap-1"
    ) as card:
        ui.label("Primeros pasos").classes("text-sm font-bold text-slate-800")
        ui.label("Crea el primer cargo").classes("text-xs text-slate-700")
        ui.label("Arrastra para mover · Shift al soltar para reasignar").classes(
            "text-xs text-slate-700"
        )

        def dismiss() -> None:
            set_onboarding_dismissed()
            card.delete()

        ui.button("Descartar", on_click=dismiss).props(
            'dense flat no-caps aria-label="Descartar guía de inicio"'
        ).classes("self-end text-sky-700")
    return card
