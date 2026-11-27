"""Puertos de persistencia para desacoplar casos de uso e infraestructura."""

from __future__ import annotations

from typing import Protocol

from sgc_orgchart.domain.models import CompanyProfile, MultiCompanyWorkspace, OrgChartEntry


class WorkspaceRepository(Protocol):
    """Contrato de almacenamiento Multi-Empresa."""

    def load_workspace(self) -> MultiCompanyWorkspace:
        """Carga el espacio de trabajo completo o crea uno por defecto."""
        ...

    def save_workspace(self, workspace: MultiCompanyWorkspace) -> None:
        """Persiste el estado completo del espacio de trabajo."""
        ...

    def list_companies(self) -> tuple[CompanyProfile, ...]:
        """Lista todas las empresas registradas."""
        ...

    def list_charts_by_company(self, company_id: str) -> tuple[OrgChartEntry, ...]:
        """Lista los organigramas pertenecientes únicamente a company_id."""
        ...
