"""Importación segura de respaldos JSON y libros Excel desde la UI."""

from __future__ import annotations

import logging
from collections.abc import Callable
from pathlib import Path

from nicegui import events, ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import DomainError, MultiCompanyWorkspace
from sgc_orgchart.exporters import import_chart_from_excel
from sgc_orgchart.infrastructure.json_io import parse_imported_json

logger = logging.getLogger(__name__)

MAX_JSON_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_EXCEL_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_UPLOAD_SUFFIXES = {".json", ".xlsx"}


async def _handle_upload(
    e: events.UploadEventArguments,
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
) -> None:
    suffix = Path(e.file.name or "").suffix.lower()
    if suffix not in ALLOWED_UPLOAD_SUFFIXES:
        ui.notify("Solo se permiten archivos .json o .xlsx", type="negative")
        return
    max_bytes = MAX_EXCEL_UPLOAD_BYTES if suffix == ".xlsx" else MAX_JSON_UPLOAD_BYTES
    try:
        chunks: list[bytes] = []
        total = 0
        async for chunk in e.file.iterate(chunk_size=1024 * 1024):
            total += len(chunk)
            if total > max_bytes:
                ui.notify(
                    f"El archivo supera el límite de {max_bytes // (1024 * 1024)} MB.",
                    type="negative",
                )
                return
            chunks.append(chunk)
        raw = b"".join(chunks)
    except Exception:  # noqa: BLE001 - error de lectura del navegador
        logger.exception("No se pudo leer el archivo importado")
        ui.notify("No se pudo leer el archivo.", type="negative")
        return

    try:
        if suffix == ".xlsx":
            imported = import_chart_from_excel(raw)
            if imported is None:
                ui.notify("Excel inválido: falta hoja 'Cargos'", type="negative")
                return
            tree, meta = imported
            service.replace_active_chart(tree, meta)
            on_refresh()
            ui.notify("Organigrama importado desde Excel")
            return

        parsed = parse_imported_json(raw.decode("utf-8", errors="replace"))
        if parsed is None:
            ui.notify("Archivo JSON inválido", type="negative")
            return
        kind, data = parsed
        if kind == "workspace-v2" and isinstance(data, MultiCompanyWorkspace):
            service.replace_workspace(data)
        elif isinstance(data, tuple):
            tree, meta_opt = data
            service.replace_active_chart(tree, meta_opt)
        else:
            ui.notify("No se pudo interpretar el respaldo.", type="negative")
            return
        on_refresh()
        ui.notify("Respaldo importado correctamente")
    except DomainError as exc:
        ui.notify(str(exc), type="negative")
    except Exception:  # noqa: BLE001 - archivo corrupto o zip-bomb
        logger.exception("Error importando archivo")
        ui.notify("El archivo está corrupto o no es válido.", type="negative")
