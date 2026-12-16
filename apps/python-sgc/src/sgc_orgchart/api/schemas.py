"""Esquemas Pydantic de entrada/salida para los endpoints REST OpenAPI 3.1."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from sgc_orgchart.domain.models import (
    CompanyTheme,
    DocumentMeta,
    NodeStyle,
    OrgNode,
    RelationType,
)


class HealthStatusResponse(BaseModel):
    """Respuesta estándar de los healthchecks /health/live y /health/ready."""

    model_config = ConfigDict(frozen=True)

    status: str
    database: str | None = None


class CreateCompanyRequest(BaseModel):
    """Solicitud de creación de una nueva empresa."""

    model_config = ConfigDict(frozen=True)

    name: str = Field(min_length=1)
    tax_id: str = ""
    default_logo_text: str | None = None
    default_logo_image: str = ""
    theme: CompanyTheme | None = None


class UpdateCompanyRequest(BaseModel):
    """Solicitud de actualización parcial de empresa."""

    model_config = ConfigDict(frozen=True)

    name: str | None = None
    tax_id: str | None = None
    default_logo_text: str | None = None
    default_logo_image: str | None = None
    theme: CompanyTheme | None = None


class CreateChartRequest(BaseModel):
    """Solicitud de creación de un nuevo organigrama dentro de una empresa."""

    model_config = ConfigDict(frozen=True)

    name: str = Field(min_length=1)


class RenameChartRequest(BaseModel):
    """Solicitud de cambio de nombre de un organigrama."""

    model_config = ConfigDict(frozen=True)

    name: str = Field(min_length=1)


class UpdateChartContentRequest(BaseModel):
    """Solicitud de actualización completa de árbol y metadatos SGC."""

    model_config = ConfigDict(frozen=True)

    orgTree: OrgNode
    docMeta: DocumentMeta


class UpdateNodeRequest(BaseModel):
    """Solicitud de actualización parcial de un cargo."""

    model_config = ConfigDict(frozen=True)

    title: str | None = None
    style: NodeStyle | None = None
    type: RelationType | None = None
    holder: str | None = Field(default=None, max_length=120)
    positions: int | None = Field(default=None, ge=0)
    vacancies: int | None = Field(default=None, ge=0)


class ReparentNodeRequest(BaseModel):
    """Solicitud de reasignación de superior directo."""

    model_config = ConfigDict(frozen=True)

    new_parent_id: str = Field(min_length=1)


class AddChildRequest(BaseModel):
    """Solicitud de creación de cargo dependiente."""

    model_config = ConfigDict(frozen=True)

    relation_type: RelationType = "line"


class ImportJsonRequest(BaseModel):
    """Solicitud de importación JSON v1 o v2."""

    model_config = ConfigDict(frozen=True)

    payload_json: str = Field(min_length=2)
