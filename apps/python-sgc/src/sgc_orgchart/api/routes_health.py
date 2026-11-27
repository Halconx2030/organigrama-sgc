"""Endpoints de observabilidad y healthcheck HTTP 200."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from sgc_orgchart.infrastructure.repository import SqlAlchemyWorkspaceRepository

from .deps import get_repository
from .schemas import HealthStatusResponse

router = APIRouter(tags=["health"])


@router.get("/health/live", response_model=HealthStatusResponse)
def health_live() -> HealthStatusResponse:
    """Verifica que el proceso ASGI está vivo."""
    return HealthStatusResponse(status="ok")


@router.get("/health/ready", response_model=HealthStatusResponse)
def health_ready(
    repo: SqlAlchemyWorkspaceRepository = Depends(get_repository),
) -> HealthStatusResponse:
    """Verifica conectividad real a SQLite/PostgreSQL."""
    try:
        repo.check_health()
        return HealthStatusResponse(status="ready", database="ok")
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
