"""Pruebas de integración FastAPI (healthchecks, CRUD multi-empresa, exportaciones y OpenAPI)."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from sgc_orgchart.api.app import MAX_HTTP_BODY_BYTES, create_api_app
from sgc_orgchart.config import Settings
from sgc_orgchart.exporters import MAX_EXCEL_BYTES


@pytest.fixture
def client() -> Iterator[TestClient]:
    app = create_api_app(Settings(database_url="sqlite:///:memory:"))
    with TestClient(app) as test_client:
        yield test_client


def test_health_and_openapi_freeze(client: TestClient) -> None:
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200

    root_dir = Path(__file__).resolve().parents[2]
    openapi_bytes = (root_dir / "openapi.json").read_bytes()
    freeze_doc = json.loads((root_dir / "openapi-freeze.json").read_text(encoding="utf-8"))
    assert hashlib.sha256(openapi_bytes).hexdigest() == freeze_doc["sha256"]


def test_multi_company_and_charts_crud_and_isolation(client: TestClient) -> None:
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


def test_exports_and_workspace_import(client: TestClient) -> None:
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


def test_revisions_endpoints_are_read_only_and_capture_snapshots(client: TestClient) -> None:
    company = client.get("/api/v1/companies").json()[0]
    cid = company["companyId"]
    chid = company["charts"][0]["chartId"]
    base_url = f"/api/v1/companies/{cid}/charts/{chid}/revisions"

    before_workspace = client.get("/api/v1/workspace/export").json()
    listed = client.get(base_url)
    assert listed.status_code == 200
    revisions = listed.json()
    assert len(revisions) == 1
    first = revisions[0]
    assert first["companyId"] == cid
    assert first["chartId"] == chid
    assert first["orgTree"]["id"] == "root"
    assert first["docMeta"]["version"] == "04"
    assert first["revisionId"] >= 1

    detail = client.get(f"{base_url}/{first['revisionId']}")
    assert detail.status_code == 200
    assert detail.json() == first
    assert client.get(f"{base_url}/999999").status_code == 404
    assert client.get("/api/v1/companies/missing/charts/x/revisions").status_code == 404
    assert client.get(f"/api/v1/companies/{cid}/charts/missing/revisions").status_code == 404

    after_workspace = client.get("/api/v1/workspace/export").json()
    assert after_workspace["activeCompanyId"] == before_workspace["activeCompanyId"]
    assert after_workspace["activeChartId"] == before_workspace["activeChartId"]

    chart = client.get(f"/api/v1/companies/{cid}/charts/{chid}").json()
    chart["orgTree"]["title"] = "GERENCIA REVISIONADA"
    updated = client.put(
        f"/api/v1/companies/{cid}/charts/{chid}",
        json={"orgTree": chart["orgTree"], "docMeta": chart["docMeta"]},
    )
    assert updated.status_code == 200
    revisions_after = client.get(base_url).json()
    assert len(revisions_after) == len(revisions) + 1
    latest = revisions_after[-1]
    assert latest["orgTree"]["title"] == "GERENCIA REVISIONADA"
    assert latest["revisionId"] > first["revisionId"]
    assert client.get(f"{base_url}/{latest['revisionId']}").json() == latest


def test_get_endpoints_do_not_mutate_active_context(client: TestClient) -> None:
    original_company = client.get("/api/v1/companies").json()[0]
    original_company_id = original_company["companyId"]
    new_company = client.post("/api/v1/companies", json={"name": "Empresa Lectura"}).json()
    new_company_id = new_company["companyId"]
    new_chart = client.post(
        f"/api/v1/companies/{new_company_id}/charts", json={"name": "Solo lectura"}
    ).json()
    new_chart_id = new_chart["chartId"]

    before = client.get("/api/v1/workspace/export").json()

    # Consultas GET sobre otra empresa/organigrama no deben activar ni persistir contexto.
    assert client.get(f"/api/v1/companies/{original_company_id}/charts").status_code == 200
    assert (
        client.get(
            f"/api/v1/companies/{original_company_id}/charts/"
            f"{original_company['charts'][0]['chartId']}"
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/v1/companies/{original_company_id}/charts/"
            f"{original_company['charts'][0]['chartId']}/export/svg"
        ).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/companies/{new_company_id}/charts/{new_chart_id}").status_code == 200
    )

    after = client.get("/api/v1/workspace/export").json()
    assert after["activeCompanyId"] == before["activeCompanyId"]
    assert after["activeChartId"] == before["activeChartId"]


def test_upload_limits_and_extension_validation(client: TestClient) -> None:
    company_id = client.get("/api/v1/companies").json()[0]["companyId"]

    too_large = b"x" * (MAX_EXCEL_BYTES + 1)
    res_size = client.post(
        f"/api/v1/companies/{company_id}/charts/import-excel",
        files={"file": ("grande.xlsx", too_large, "application/octet-stream")},
    )
    assert res_size.status_code == 413

    res_ext = client.post(
        f"/api/v1/companies/{company_id}/charts/import-excel",
        files={"file": ("datos.csv", b"a,b", "text/csv")},
    )
    assert res_ext.status_code == 400

    res_body = client.post(
        "/api/v1/workspace/import",
        content=b"{}",
        headers={"content-length": str(MAX_HTTP_BODY_BYTES + 1)},
    )
    assert res_body.status_code == 413


def test_chart_routes_return_404_for_missing_company_or_chart(client: TestClient) -> None:
    company = client.get("/api/v1/companies").json()[0]
    cid = company["companyId"]
    chid = company["charts"][0]["chartId"]
    missing_company = "company-inexistente"
    missing_chart = "chart-inexistente"

    assert client.get(f"/api/v1/companies/{missing_company}/charts").status_code == 404
    assert (
        client.post(
            f"/api/v1/companies/{missing_company}/charts", json={"name": "Nuevo"}
        ).status_code
        == 404
    )
    assert client.get(f"/api/v1/companies/{cid}/charts/{missing_chart}").status_code == 404

    chart_payload = {
        "orgTree": company["charts"][0]["orgTree"],
        "docMeta": company["charts"][0]["docMeta"],
    }
    assert (
        client.put(
            f"/api/v1/companies/{missing_company}/charts/{chid}", json=chart_payload
        ).status_code
        == 404
    )
    assert (
        client.put(
            f"/api/v1/companies/{cid}/charts/{missing_chart}", json=chart_payload
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/companies/{cid}/charts/{missing_chart}", json={"name": "Nuevo"}
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/companies/{missing_company}/charts/{chid}", json={"name": "Nuevo"}
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/companies/{cid}/charts/{missing_chart}").status_code == 404
    assert (
        client.post(f"/api/v1/companies/{cid}/charts/{missing_chart}/undo").status_code == 404
    )
    assert (
        client.post(f"/api/v1/companies/{cid}/charts/{missing_chart}/redo").status_code == 404
    )
    assert (
        client.post(f"/api/v1/companies/{missing_company}/charts/{chid}/undo").status_code == 404
    )
    assert (
        client.post(f"/api/v1/companies/{missing_company}/charts/{chid}/redo").status_code == 404
    )


def test_chart_routes_validation_errors(client: TestClient) -> None:
    company = client.get("/api/v1/companies").json()[0]
    cid = company["companyId"]
    chid = company["charts"][0]["chartId"]

    # Último organigrama de la empresa: no se puede eliminar
    assert client.delete(f"/api/v1/companies/{cid}/charts/{chid}").status_code == 400
    # Renombrar con nombre vacío/solo espacios -> error de dominio 400
    whitespace_name = "   "
    assert (
        client.patch(
            f"/api/v1/companies/{cid}/charts/{chid}", json={"name": whitespace_name}
        ).status_code
        == 400
    )
    # Nombre vacío rechazado por validación Pydantic -> 422
    assert (
        client.patch(f"/api/v1/companies/{cid}/charts/{chid}", json={"name": ""}).status_code
        == 422
    )


def test_chart_routes_domain_error_branches_with_fake_service() -> None:
    from sgc_orgchart.api.deps import get_service
    from sgc_orgchart.domain import DomainError

    class FailingService:
        def select_company(self, _company_id: str) -> None:
            return None

        def select_chart(self, _chart_id: str) -> None:
            return None

        def replace_active_chart(self, *_args: object) -> object:
            raise DomainError("Árbol inválido")

        def rename_chart_entry(self, *_args: object) -> object:
            raise DomainError("Nombre inválido")

    app = create_api_app(Settings(database_url="sqlite:///:memory:"))
    app.dependency_overrides[get_service] = FailingService
    with TestClient(app) as local_client:
        put_res = local_client.put(
            "/api/v1/companies/c1/charts/ch1",
            json={
                "orgTree": {"id": "root", "title": "X", "style": "primary", "type": "line"},
                "docMeta": {
                    "logo": "",
                    "logoImage": "",
                    "version": "",
                    "date": "",
                    "preparedBy": "",
                    "preparedRole": "",
                    "reviewedBy": "",
                    "reviewedRole": "",
                    "approvedBy": "",
                    "approvedRole": "",
                    "versions": [],
                },
            },
        )
        assert put_res.status_code == 400
        patch_res = local_client.patch(
            "/api/v1/companies/c1/charts/ch1", json={"name": "Nuevo"}
        )
        assert patch_res.status_code == 400


def test_export_and_import_error_paths(client: TestClient) -> None:
    from io import BytesIO

    from openpyxl import Workbook

    company = client.get("/api/v1/companies").json()[0]
    cid = company["companyId"]
    chid = company["charts"][0]["chartId"]

    assert (
        client.get(f"/api/v1/companies/missing-company/charts/{chid}/export/svg").status_code
        == 404
    )
    assert (
        client.get(f"/api/v1/companies/{cid}/charts/missing-chart/export/svg").status_code == 404
    )

    # Importar un organigrama v1 (chart-v1) por el endpoint de workspace
    chart_v1 = client.get(f"/api/v1/companies/{cid}/charts/{chid}/export/json")
    assert chart_v1.status_code == 200
    ws_import = client.post(
        "/api/v1/workspace/import", json={"payload_json": chart_v1.text}
    )
    assert ws_import.status_code == 200

    # Empresa inexistente en importación Excel -> 404
    res_missing_company = client.post(
        "/api/v1/companies/empresa-inexistente/charts/import-excel",
        files={"file": ("org.xlsx", b"contenido", "application/octet-stream")},
    )
    assert res_missing_company.status_code == 404

    # Contenido que no es un .xlsx válido -> ValueError -> 400
    res_invalid = client.post(
        f"/api/v1/companies/{cid}/charts/import-excel",
        files={"file": ("roto.xlsx", b"no-es-un-zip", "application/octet-stream")},
    )
    assert res_invalid.status_code == 400

    # Libro Excel válido pero sin hoja 'Cargos' -> imported None -> 400
    wb = Workbook()
    wb.active.title = "OtraHoja"
    buf = BytesIO()
    wb.save(buf)
    res_no_sheet = client.post(
        f"/api/v1/companies/{cid}/charts/import-excel",
        files={
            "file": (
                "sin-cargos.xlsx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert res_no_sheet.status_code == 400


def test_health_ready_returns_503_when_repository_fails() -> None:
    from sgc_orgchart.api.deps import get_repository

    class BrokenRepository:
        def check_health(self) -> None:
            raise RuntimeError("SQLite caído")

    app = create_api_app(Settings(database_url="sqlite:///:memory:"))
    app.dependency_overrides[get_repository] = BrokenRepository
    with TestClient(app) as local_client:
        res = local_client.get("/health/ready")
        assert res.status_code == 503
        assert res.json()["detail"] == "Database unavailable"


def test_invalid_content_length_header_returns_400(client: TestClient) -> None:
    res = client.post(
        "/api/v1/workspace/import",
        content=b"{}",
        headers={"content-length": "no-numerico"},
    )
    assert res.status_code == 400
