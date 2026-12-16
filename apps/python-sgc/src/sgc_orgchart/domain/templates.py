"""Plantillas de industria compartidas y validación contra el contrato de dominio."""

from __future__ import annotations

import json
import sys
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel, ConfigDict

from .models import DocumentMeta, OrgNode

TEMPLATE_ORDER = ("manufactura", "salud", "retail", "servicios")


class OrgChartTemplate(BaseModel):
    """Plantilla base de organigrama con árbol y metadatos SGC listos para clonar."""

    model_config = ConfigDict(frozen=True)

    templateId: str
    name: str
    description: str = ""
    orgTree: OrgNode
    docMeta: DocumentMeta


def _templates_dir() -> Path | None:
    """Localiza shared/templates en repo, CWD o extra PyInstaller (sys._MEIPASS)."""
    candidates: list[Path] = []
    meipass = getattr(sys, "_MEIPASS", None)
    if isinstance(meipass, str):
        candidates.append(Path(meipass) / "shared" / "templates")
    candidates.append(Path(__file__).resolve().parents[5] / "shared" / "templates")
    candidates.append(Path.cwd() / "shared" / "templates")
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return None


@lru_cache(maxsize=1)
def list_templates() -> tuple[OrgChartTemplate, ...]:
    """Carga las plantillas de industria en orden estable."""
    directory = _templates_dir()
    if directory is None:
        return ()
    templates: list[OrgChartTemplate] = []
    for template_id in TEMPLATE_ORDER:
        path = directory / f"{template_id}.json"
        if not path.is_file():
            continue
        raw = json.loads(path.read_text(encoding="utf-8"))
        templates.append(OrgChartTemplate.model_validate(raw))
    return tuple(templates)


def get_template(template_id: str) -> OrgChartTemplate | None:
    """Devuelve una plantilla por identificador o None si no existe."""
    for template in list_templates():
        if template.templateId == template_id:
            return template
    return None
