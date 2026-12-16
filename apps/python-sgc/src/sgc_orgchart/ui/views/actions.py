"""Acciones transversales de la interfaz NiceGUI."""

from __future__ import annotations

import logging
from collections.abc import Callable

from nicegui import ui

from sgc_orgchart.domain import DomainError

logger = logging.getLogger(__name__)


def _run_refresh(action: Callable[[], object], on_refresh: Callable[[], None]) -> bool:
    """Ejecuta una acción de dominio y traduce cualquier error a feedback UI."""
    try:
        result = action()
    except DomainError as exc:
        ui.notify(str(exc), type="negative")
        return False
    except Exception:  # noqa: BLE001 - la UI debe sobrevivir a fallos inesperados
        logger.exception("Error inesperado ejecutando una acción del editor")
        ui.notify("Ocurrió un error inesperado. Revisa el registro local.", type="negative")
        return False
    if result is False:
        ui.notify("No hay cambios para aplicar.", type="info")
        return False
    on_refresh()
    return True
