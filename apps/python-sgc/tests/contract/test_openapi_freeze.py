"""Pruebas de congelamiento del contrato OpenAPI 3.1 (hash y regeneración exacta)."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from fastapi.testclient import TestClient

from sgc_orgchart.api.app import create_api_app
from sgc_orgchart.config import Settings

APP_DIR = Path(__file__).resolve().parents[2]


def test_openapi_matches_freeze_hash_and_is_openapi_31() -> None:
    openapi_bytes = (APP_DIR / "openapi.json").read_bytes()
    freeze_doc = json.loads((APP_DIR / "openapi-freeze.json").read_text(encoding="utf-8"))
    openapi_doc = json.loads(openapi_bytes)

    assert openapi_doc["openapi"].startswith("3.1")
    assert openapi_doc["openapi"] == freeze_doc["openapi_version"]
    assert openapi_doc["info"]["title"] == freeze_doc["title"]
    assert openapi_doc["info"]["version"] == freeze_doc["version"]
    assert hashlib.sha256(openapi_bytes).hexdigest() == freeze_doc["sha256"]


def test_openapi_can_be_regenerated_exactly_from_fastapi_app() -> None:
    openapi_bytes = (APP_DIR / "openapi.json").read_bytes()
    app = create_api_app(Settings(database_url="sqlite:///:memory:"))
    with TestClient(app):
        regenerated = json.dumps(app.openapi(), indent=2, ensure_ascii=False).encode("utf-8")

    assert regenerated == openapi_bytes


def test_openapi_declares_expected_multi_company_routes() -> None:
    openapi_doc = json.loads((APP_DIR / "openapi.json").read_text(encoding="utf-8"))
    paths = openapi_doc["paths"]

    assert "/health/live" in paths
    assert "/health/ready" in paths
    assert "/api/v1/companies" in paths
    assert "/api/v1/companies/{company_id}/charts" in paths
    assert "/api/v1/companies/{company_id}/charts/{chart_id}/export/{fmt}" in paths
    assert "/api/v1/workspace/import" in paths
