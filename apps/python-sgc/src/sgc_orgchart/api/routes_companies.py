"""Rutas REST Multi-Empresa (/api/v1/companies)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import CompanyProfile, EntityNotFoundError, LastEntityError

from .deps import get_service
from .schemas import CreateCompanyRequest, UpdateCompanyRequest

router = APIRouter(prefix="/api/v1/companies", tags=["companies"])


@router.get("", response_model=list[CompanyProfile])
def list_companies(
    service: OrgChartWorkspaceService = Depends(get_service),
) -> list[CompanyProfile]:
    """Lista todas las empresas aisladas del espacio de trabajo."""
    return list(service.workspace.companies)


@router.post("", response_model=CompanyProfile, status_code=201)
def create_company_endpoint(
    body: CreateCompanyRequest,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> CompanyProfile:
    """Crea una nueva empresa y la activa."""
    return service.create_company_profile(
        name=body.name,
        tax_id=body.tax_id,
        default_logo_text=body.default_logo_text,
        default_logo_image=body.default_logo_image,
        theme=body.theme,
    )


@router.put("/{company_id}", response_model=CompanyProfile)
def update_company_endpoint(
    company_id: str,
    body: UpdateCompanyRequest,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> CompanyProfile:
    """Actualiza datos corporativos y paleta SGC de una empresa."""
    try:
        return service.update_company_profile(
            company_id=company_id,
            name=body.name,
            tax_id=body.tax_id,
            default_logo_text=body.default_logo_text,
            default_logo_image=body.default_logo_image,
            theme=body.theme,
        )
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/{company_id}", status_code=204)
def delete_company_endpoint(
    company_id: str,
    service: OrgChartWorkspaceService = Depends(get_service),
) -> None:
    """Elimina una empresa siempre que exista al menos otra."""
    try:
        service.delete_company_profile(company_id)
    except EntityNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except LastEntityError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
