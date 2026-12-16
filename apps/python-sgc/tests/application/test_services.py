"""Pruebas unitarias de HistoryManager y OrgChartWorkspaceService."""

from collections.abc import Iterator

import pytest

from sgc_orgchart.application import HistoryManager, HistorySnapshot, OrgChartWorkspaceService
from sgc_orgchart.application.history import MAX_UNDO_HISTORY
from sgc_orgchart.domain import (
    DEFAULT_META,
    DEFAULT_ORG_DATA,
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
