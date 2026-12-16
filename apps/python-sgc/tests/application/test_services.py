"""Pruebas unitarias de HistoryManager y OrgChartWorkspaceService."""

from collections.abc import Iterator

import pytest

from sgc_orgchart.application import HistoryManager, HistorySnapshot, OrgChartWorkspaceService
from sgc_orgchart.application.history import MAX_UNDO_HISTORY
from sgc_orgchart.domain import (
    DEFAULT_META,
    DEFAULT_ORG_DATA,
    ChartRevisionEntry,
    EntityNotFoundError,
    MultiCompanyWorkspace,
)
from sgc_orgchart.infrastructure import (
    SqlAlchemyWorkspaceRepository,
    create_db_engine,
    create_session_factory,
)


@pytest.fixture
def service() -> Iterator[OrgChartWorkspaceService]:
    engine = create_db_engine("sqlite:///:memory:")
    repo = SqlAlchemyWorkspaceRepository(create_session_factory(engine))
    repo.ensure_schema()
    try:
        yield OrgChartWorkspaceService(repo)
    finally:
        repo.dispose()


def test_history_manager_limit_and_undo_redo() -> None:
    manager = HistoryManager()
    chart_id = "c-1"
    for i in range(MAX_UNDO_HISTORY + 5):
        manager.push_snapshot(
            chart_id,
            HistorySnapshot(
                org_tree=DEFAULT_ORG_DATA,
                doc_meta=DEFAULT_META.model_copy(update={"version": str(i)}),
                selected_node_id="root",
            ),
        )
    steps = 0
    while manager.can_undo(chart_id):
        snap = manager.undo(
            chart_id,
            HistorySnapshot(
                org_tree=DEFAULT_ORG_DATA, doc_meta=DEFAULT_META, selected_node_id="root"
            ),
        )
        assert snap is not None
        steps += 1
    assert steps == MAX_UNDO_HISTORY


def test_workspace_service_end_to_end(service: OrgChartWorkspaceService) -> None:
    service.select_node("asist-com")
    service.update_selected_node(title="EJECUTIVO COMERCIAL")
    assert service.can_undo is True
    assert service.undo() is True
    assert service.can_redo is True
    assert service.redo() is True

    company_b = service.create_company_profile(name="Empresa B")
    assert len(service.workspace.companies) == 2
    assert service.active_company.companyId == company_b.companyId
    assert isinstance(service.workspace, MultiCompanyWorkspace)


class _FakeRepo:
    def __init__(self) -> None:
        self.fail = False
        self.saved = 0

    def load_workspace(self) -> MultiCompanyWorkspace:
        from sgc_orgchart.domain import create_default_workspace

        return create_default_workspace()

    def save_workspace(self, workspace: MultiCompanyWorkspace) -> None:
        if self.fail:
            raise RuntimeError("base de datos caída")
        self.saved += 1


def test_service_tracks_save_status_and_errors() -> None:
    repo = _FakeRepo()
    service = OrgChartWorkspaceService(repo)  # type: ignore[arg-type]
    assert service.save_status == "saved"

    service.select_node("asist-com")
    service.update_selected_node(title="EJECUTIVO COMERCIAL")
    assert service.save_status == "saved"
    assert repo.saved >= 1

    repo.fail = True
    with pytest.raises(RuntimeError):
        service.update_selected_node(title="OTRO CARGO")
    assert service.save_status == "error"

    repo.fail = False
    service.create_company_profile(name="Empresa Recuperada")
    assert service.save_status == "saved"


def test_service_restores_revision_with_undo_and_new_snapshot(
    service: OrgChartWorkspaceService,
) -> None:
    company_id = service.active_company.companyId
    chart_id = service.active_chart.chartId
    initial_title = service.active_chart.orgTree.title
    initial_revisions = service.list_chart_revisions(company_id, chart_id)
    assert len(initial_revisions) == 1
    initial_revision_id = initial_revisions[0].revisionId

    service.replace_active_chart(
        service.active_chart.orgTree.model_copy(update={"title": "GERENCIA TEMPORAL"})
    )
    assert service.active_chart.orgTree.title == "GERENCIA TEMPORAL"
    after_edit = service.list_chart_revisions(company_id, chart_id)
    assert len(after_edit) == 2

    restored = service.restore_revision(initial_revision_id)
    assert restored.orgTree.title == initial_title
    assert service.can_undo is True
    after_restore = service.list_chart_revisions(company_id, chart_id)
    assert len(after_restore) == 3
    assert after_restore[-1].orgTree is not None
    assert after_restore[-1].orgTree.title == initial_title

    with pytest.raises(EntityNotFoundError):
        service.restore_revision(999999)


def test_service_restore_rejects_revision_without_snapshot(
    service: OrgChartWorkspaceService, monkeypatch: pytest.MonkeyPatch
) -> None:
    stub = ChartRevisionEntry(
        revisionId=1,
        companyId=service.active_company.companyId,
        chartId=service.active_chart.chartId,
        version="01",
        description="Legacy",
        responsible="",
        revisionDate="01-01-2026",
    )
    monkeypatch.setattr(
        service._repo, "get_chart_revision", lambda company_id, chart_id, revision_id: stub
    )
    with pytest.raises(EntityNotFoundError):
        service.restore_revision(1)
