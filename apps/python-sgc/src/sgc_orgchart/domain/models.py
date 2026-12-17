"""Modelos inmutables de dominio SGC usando Pydantic v2."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

NodeStyle = Literal["primary", "highlight", "soft"]
RelationType = Literal["line", "staff"]


class NodePosition(BaseModel):
    """Posición manual de un cargo en coordenadas del organigrama (centro X, borde superior Y)."""

    model_config = ConfigDict(frozen=True)

    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)


class OrgNode(BaseModel):
    """Nodo jerárquico inmutable de un organigrama."""

    model_config = ConfigDict(frozen=True)

    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    style: NodeStyle = "primary"
    type: RelationType = "line"
    children: tuple[OrgNode, ...] = ()
    holder: str | None = Field(default=None, max_length=120)
    positions: int | None = Field(default=None, ge=0)
    vacancies: int | None = Field(default=None, ge=0)
    position: NodePosition | None = None

    @model_validator(mode="after")
    def _validate_staffing(self) -> OrgNode:
        """Valida coherencia entre dotación y vacantes declaradas."""
        if self.vacancies is not None:
            if self.positions is None:
                raise ValueError("vacancies requiere positions")
            if self.vacancies > self.positions:
                raise ValueError("vacancies no puede superar positions")
        return self


class VersionEntry(BaseModel):
    """Registro individual en la tabla de control de cambios SGC."""

    model_config = ConfigDict(frozen=True)

    ver: str = ""
    desc: str = ""
    resp: str = ""
    date: str = ""


class DocumentMeta(BaseModel):
    """Metadatos institucionales del documento SGC A4."""

    model_config = ConfigDict(frozen=True)

    logo: str = "Mi Empresa"
    logoImage: str = ""
    version: str = "04"
    date: str = "01-03-2026"
    preparedBy: str = "Ana Navarrete"
    preparedRole: str = "Gestión de Personas"
    reviewedBy: str = "Catalina Esquivel"
    reviewedRole: str = "Gte RRHH"
    approvedBy: str = "Ariel Maturana"
    approvedRole: str = "Gerente General"
    versions: tuple[VersionEntry, ...] = ()


class CompanyTheme(BaseModel):
    """Paleta de colores corporativa por empresa."""

    model_config = ConfigDict(frozen=True)

    primaryColor: str = Field(default="#bce3fa", pattern=r"^#[0-9a-fA-F]{6}$")
    highlightColor: str = Field(default="#60a5fa", pattern=r"^#[0-9a-fA-F]{6}$")
    softColor: str = Field(default="#d9e6fc", pattern=r"^#[0-9a-fA-F]{6}$")


class OrgChartEntry(BaseModel):
    """Organigrama individual perteneciente a una empresa."""

    model_config = ConfigDict(frozen=True)

    chartId: str = Field(min_length=1)
    name: str = Field(min_length=1)
    updatedAt: str = Field(min_length=1)
    orgTree: OrgNode
    docMeta: DocumentMeta


class CompanyProfile(BaseModel):
    """Perfil de empresa aislada con su catálogo de organigramas."""

    model_config = ConfigDict(frozen=True)

    companyId: str = Field(min_length=1)
    name: str = Field(min_length=1)
    taxId: str = ""
    defaultLogoText: str = "Mi Empresa"
    defaultLogoImage: str = ""
    theme: CompanyTheme = Field(default_factory=CompanyTheme)
    charts: tuple[OrgChartEntry, ...] = Field(min_length=1)


class MultiCompanyWorkspace(BaseModel):
    """Contrato raíz schemaVersion=2 compartido con Web TS."""

    model_config = ConfigDict(frozen=True)

    schemaVersion: Literal[2] = 2
    activeCompanyId: str = Field(min_length=1)
    activeChartId: str = Field(min_length=1)
    companies: tuple[CompanyProfile, ...] = Field(min_length=1)


class OrgChartDocumentV1(BaseModel):
    """Contrato legado v1 para retrocompatibilidad de respaldos."""

    model_config = ConfigDict(frozen=True)

    schemaVersion: Literal[1] = 1
    orgTree: OrgNode
    docMeta: DocumentMeta
    exportedAt: str | None = None


class ChartRevisionEntry(BaseModel):
    """Revisión persistida de un organigrama con snapshot estructural opcional."""

    model_config = ConfigDict(frozen=True)

    revisionId: int
    companyId: str
    chartId: str
    version: str
    description: str
    responsible: str
    revisionDate: str
    orgTree: OrgNode | None = None
    docMeta: DocumentMeta | None = None
