"""Pruebas de endurecimiento de la API local (origen, CORS y token opcional)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from sgc_orgchart.api.app import _request_origin, allowed_local_origin, create_api_app
from sgc_orgchart.config import Settings


@pytest.fixture
def secure_client(tmp_path: Path) -> Iterator[TestClient]:
    settings = Settings(
        database_url="sqlite:///:memory:",
        api_token="secreto-local",
        backup_dir=str(tmp_path / "backups"),
    )
    with TestClient(create_api_app(settings)) as client:
        yield client


def test_allowed_local_origin_helpers() -> None:
    assert allowed_local_origin("http://localhost:8080")
    assert allowed_local_origin("https://127.0.0.1:5173")
    assert allowed_local_origin("http://[::1]:3000")
    assert not allowed_local_origin("https://evil.example")
    assert not allowed_local_origin("ftp://localhost")

    class FakeRequest:
        def __init__(self, headers: dict[str, str]) -> None:
            self.headers = headers

    origin_only = FakeRequest({"origin": "http://localhost:8080", "referer": "https://evil.example"})
    assert _request_origin(origin_only) == "http://localhost:8080"
    referer_only = FakeRequest({"referer": "http://127.0.0.1:9000/app?x=1"})
    assert _request_origin(referer_only) == "http://127.0.0.1:9000"
    empty = FakeRequest({})
    assert _request_origin(empty) is None


def test_mutations_require_token_and_allowed_origin(secure_client: TestClient) -> None:
    base_headers = {"X-SGC-Token": "secreto-local"}
    payload = {"name": "Empresa Segura"}

    assert secure_client.get("/api/v1/companies").status_code == 200
    assert secure_client.post("/api/v1/companies", json=payload).status_code == 401
    assert (
        secure_client.post(
            "/api/v1/companies",
            json=payload,
            headers={"X-SGC-Token": "incorrecto", "Origin": "http://localhost:8080"},
        ).status_code
        == 401
    )
    external_origin = secure_client.post(
        "/api/v1/companies",
        json=payload,
        headers={**base_headers, "Origin": "https://evil.example"},
    )
    assert external_origin.status_code == 403
    assert external_origin.json()["detail"] == "Origen no permitido."

    external_referer = secure_client.post(
        "/api/v1/companies",
        json=payload,
        headers={**base_headers, "Referer": "https://evil.example/form"},
    )
    assert external_referer.status_code == 403

    created = secure_client.post(
        "/api/v1/companies",
        json=payload,
        headers={**base_headers, "Origin": "http://localhost:8080"},
    )
    assert created.status_code == 201
    company_id = created.json()["companyId"]
    assert (
        secure_client.delete(
            f"/api/v1/companies/{company_id}",
            headers={**base_headers, "Origin": "null"},
        ).status_code
        == 204
    )


def test_cors_preflight_allows_only_local_origins(secure_client: TestClient) -> None:
    allowed = secure_client.options(
        "/api/v1/companies",
        headers={
            "Origin": "http://localhost:8080",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:8080"

    blocked = secure_client.options(
        "/api/v1/companies",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert blocked.status_code == 400
