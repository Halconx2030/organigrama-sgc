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
