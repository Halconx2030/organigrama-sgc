"""Pruebas de integración FastAPI (healthchecks, CRUD multi-empresa, exportaciones y OpenAPI)."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from fastapi.testclient import TestClient

from sgc_orgchart.api.app import create_api_app
from sgc_orgchart.config import Settings


def _create_client() -> TestClient:
    app = create_api_app(Settings(database_url="sqlite:///:memory:"))
    return TestClient(app)


def test_health_and_openapi_freeze() -> None:
    client = _create_client()
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200

    root_dir = Path(__file__).resolve().parents[2]
    openapi_bytes = (root_dir / "openapi.json").read_bytes()
    freeze_doc = json.loads((root_dir / "openapi-freeze.json").read_text(encoding="utf-8"))
    assert hashlib.sha256(openapi_bytes).hexdigest() == freeze_doc["sha256"]


def test_multi_company_and_charts_crud_and_isolation() -> None:
    client = _create_client()

    companies = client.get("/api/v1/companies").json()
    assert len(companies) == 1
    comp_a_id = companies[0]["companyId"]

    res_b = client.post(
        "/api/v1/companies",
        json={"name": "Empresa B", "tax_id": "77.111.222-3"},
    )
    assert res_b.status_code == 201
    comp_b_id = res_b.json()["companyId"]

    assert (
        client.put(f"/api/v1/companies/{comp_b_id}", json={"name": "Empresa B Editada"}).status_code
        == 200
    )
    assert client.put("/api/v1/companies/missing", json={"name": "X"}).status_code == 404

    chart_res = client.post(f"/api/v1/companies/{comp_b_id}/charts", json={"name": "Planta Sur"})
    assert chart_res.status_code == 201
    chart_b_id = chart_res.json()["chartId"]

    rename_res = client.patch(
        f"/api/v1/companies/{comp_b_id}/charts/{chart_b_id}",
        json={"name": "Planta Sur Renombrada"},
    )
    assert rename_res.status_code == 200
    assert rename_res.json()["name"] == "Planta Sur Renombrada"

    charts_a = client.get(f"/api/v1/companies/{comp_a_id}/charts").json()
    charts_b = client.get(f"/api/v1/companies/{comp_b_id}/charts").json()
    assert len(charts_a) == 1
    assert len(charts_b) == 2

    # Aislamiento: chart_b_id no pertenece a comp_a_id
    assert client.get(f"/api/v1/companies/{comp_a_id}/charts/{chart_b_id}").status_code == 404

    # Undo/Redo y actualización
    chart_obj = client.get(f"/api/v1/companies/{comp_b_id}/charts/{chart_b_id}").json()
    chart_obj["orgTree"]["title"] = "GERENCIA SUR"
    upd = client.put(
        f"/api/v1/companies/{comp_b_id}/charts/{chart_b_id}",
        json={"orgTree": chart_obj["orgTree"], "docMeta": chart_obj["docMeta"]},
    )
    assert upd.status_code == 200
    assert client.post(f"/api/v1/companies/{comp_b_id}/charts/{chart_b_id}/undo").status_code == 200
    assert client.post(f"/api/v1/companies/{comp_b_id}/charts/{chart_b_id}/redo").status_code == 200

    assert client.delete(f"/api/v1/companies/{comp_b_id}/charts/{chart_b_id}").status_code == 204
    assert client.delete(f"/api/v1/companies/{comp_b_id}").status_code == 204
    # No se puede eliminar la última empresa
    assert client.delete(f"/api/v1/companies/{comp_a_id}").status_code == 400


def test_exports_and_workspace_import() -> None:
    client = _create_client()
    company = client.get("/api/v1/companies").json()[0]
    cid = company["companyId"]
    chid = company["charts"][0]["chartId"]

    assert client.get(f"/api/v1/companies/{cid}/charts/{chid}/export/svg").status_code == 200
    assert client.get(f"/api/v1/companies/{cid}/charts/{chid}/export/png").content.startswith(
        b"\x89PNG"
    )
    assert client.get(f"/api/v1/companies/{cid}/charts/{chid}/export/pdf").content.startswith(
        b"%PDF-"
    )
    xlsx_res = client.get(f"/api/v1/companies/{cid}/charts/{chid}/export/excel")
    assert xlsx_res.status_code == 200
    assert client.get(f"/api/v1/companies/{cid}/charts/{chid}/export/json").status_code == 200
    assert client.get(f"/api/v1/companies/{cid}/charts/{chid}/export/unknown").status_code == 400

    # Import Excel round-trip
    imp_xl = client.post(
        f"/api/v1/companies/{cid}/charts/import-excel",
        files={
            "file": (
                "org.xlsx",
                xlsx_res.content,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert imp_xl.status_code == 200

    # Export e Import Workspace v2
    ws_json = client.get("/api/v1/workspace/export").text
    assert (
        client.post("/api/v1/workspace/import", json={"payload_json": ws_json}).status_code == 200
    )
    assert client.post("/api/v1/workspace/import", json={"payload_json": "{bad"}).status_code == 400
