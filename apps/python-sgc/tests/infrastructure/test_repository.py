"""Pruebas de repositorio SQLAlchemy (aislamiento multi-empresa) y JSON I/O."""

import json
from pathlib import Path

from sqlalchemy import func, select

from sgc_orgchart.domain import (
    VersionEntry,
    create_company,
    create_default_workspace,
    delete_company,
    get_active_chart,
    update_active_chart_content,
)
from sgc_orgchart.infrastructure import (
    SqlAlchemyWorkspaceRepository,
    create_db_engine,
    create_session_factory,
    export_chart_v1_json,
    export_workspace_json,
    parse_imported_json,
)
from sgc_orgchart.infrastructure.orm_models import ChartRevisionRow

GOLDEN_PATH = Path(__file__).resolve().parents[4] / "shared" / "schemas" / "golden-trees.json"
GOLDEN = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


def test_repository_multi_company_isolation() -> None:
    engine = create_db_engine("sqlite:///:memory:")
    repo = SqlAlchemyWorkspaceRepository(create_session_factory(engine))
    try:
        repo.ensure_schema()

        ws = create_default_workspace()
        ws = create_company(ws, name="Empresa B", tax_id="99.888.777-6")
        repo.save_workspace(ws)

        loaded = repo.load_workspace()
        assert len(loaded.companies) == 2

        comp_a_id = loaded.companies[0].companyId
        comp_b_id = loaded.companies[1].companyId
        charts_a = repo.list_charts_by_company(comp_a_id)
        charts_b = repo.list_charts_by_company(comp_b_id)
        assert len(charts_a) == 1
        assert len(charts_b) == 1
        assert charts_a[0].chartId != charts_b[0].chartId
        assert repo.check_health() is True
    finally:
        repo.dispose()


def test_json_io_v1_and_v2_round_trip() -> None:
    ws = create_default_workspace()
    v2_json = export_workspace_json(ws)
    parsed_v2 = parse_imported_json(v2_json)
    assert parsed_v2 is not None
    assert parsed_v2[0] == "workspace-v2"

    chart = ws.companies[0].charts[0]
    v1_json = export_chart_v1_json(chart.orgTree, chart.docMeta)
    parsed_v1 = parse_imported_json(v1_json)
    assert parsed_v1 is not None
    assert parsed_v1[0] == "chart-v1"

    legacy = parse_imported_json(json.dumps(GOLDEN["legacyV1Doc"]))
    assert legacy is not None
    assert legacy[0] == "chart-v1"
    assert parse_imported_json("{bad json") is None


def test_repository_preserves_audit_revisions_on_save() -> None:
    engine = create_db_engine("sqlite:///:memory:")
    session_factory = create_session_factory(engine)
    repo = SqlAlchemyWorkspaceRepository(session_factory)
    try:
        repo.ensure_schema()
        ws = create_default_workspace()
        repo.save_workspace(ws)

        with session_factory() as session:
            baseline = session.scalar(select(func.count()).select_from(ChartRevisionRow))

        chart = get_active_chart(ws)
        extra = VersionEntry(ver="99", desc="Prueba de auditoría", resp="QA", date="01-01-2026")
        updated_meta = chart.docMeta.model_copy(
            update={"versions": (*chart.docMeta.versions, extra)}
        )
        ws = update_active_chart_content(ws, chart.orgTree, updated_meta)
        repo.save_workspace(ws)

        with session_factory() as session:
            after_insert = session.scalar(select(func.count()).select_from(ChartRevisionRow))
        assert after_insert == (baseline or 0) + 1

        # Guardar de nuevo no duplica ni borra revisiones existentes.
        repo.save_workspace(ws)
        with session_factory() as session:
            after_resave = session.scalar(select(func.count()).select_from(ChartRevisionRow))
        assert after_resave == after_insert

        ws = create_company(ws, name="Empresa B")
        repo.save_workspace(ws)
        deleted_id = ws.companies[0].companyId
        ws = delete_company(ws, deleted_id)
        repo.save_workspace(ws)
        with session_factory() as session:
            deleted_rows = session.scalar(
                select(func.count())
                .select_from(ChartRevisionRow)
                .where(ChartRevisionRow.company_id == deleted_id)
            )
            remaining = session.scalar(select(func.count()).select_from(ChartRevisionRow))
        assert deleted_rows == 0
        assert (remaining or 0) > 0
    finally:
        repo.dispose()
