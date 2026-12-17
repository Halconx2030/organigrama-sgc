"""Pruebas de servicios para mover cargos y restablecer posiciones."""

from collections.abc import Iterator

import pytest

from sgc_orgchart.application import OrgChartWorkspaceService
from sgc_orgchart.domain import DEFAULT_ORG_DATA, EntityNotFoundError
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


def test_move_node_position_persists_and_supports_undo_redo(
    service: OrgChartWorkspaceService,
) -> None:
    assert service.active_chart.orgTree == DEFAULT_ORG_DATA
    entry = service.move_node_position("adm-cert", 321.456, 654.321)
    assert entry.orgTree.id == DEFAULT_ORG_DATA.id
    moved = service.active_chart.orgTree
    from sgc_orgchart.domain import find_node_and_parent

    found = find_node_and_parent("adm-cert", moved)
    assert found is not None and found.node.position is not None
    assert found.node.position.x == pytest.approx(321.46)
    assert found.node.position.y == pytest.approx(654.32)
    assert service.selected_node_id == "adm-cert"
    assert service.can_undo is True

    assert service.undo() is True
    undo_found = find_node_and_parent("adm-cert", service.active_chart.orgTree)
    assert undo_found is not None and undo_found.node.position is None
    assert service.can_redo is True

    assert service.redo() is True
    redo_found = find_node_and_parent("adm-cert", service.active_chart.orgTree)
    assert redo_found is not None and redo_found.node.position is not None

    with pytest.raises(EntityNotFoundError):
        service.move_node_position("no-existe", 1, 2)


def test_reset_node_positions_noop_and_restore_with_undo(
    service: OrgChartWorkspaceService,
) -> None:
    before = service.active_chart
    after_noop = service.reset_node_positions()
    assert after_noop == before
    assert service.can_undo is False

    service.move_node_position("adm-cert", 100, 200)
    service.move_node_position("jefe-procesos", 300, 400)
    reset_entry = service.reset_node_positions()
    from sgc_orgchart.domain import tree_has_manual_positions

    assert tree_has_manual_positions(reset_entry.orgTree) is False
    assert service.undo() is True
    assert tree_has_manual_positions(service.active_chart.orgTree) is True


def test_reparent_and_update_preserve_or_clear_positions(
    service: OrgChartWorkspaceService,
) -> None:
    service.move_node_position("adm-cert", 50, 60)
    service.select_node("adm-cert")
    updated = service.update_selected_node(title="NUEVO CARGO")
    from sgc_orgchart.domain import find_node_and_parent

    found = find_node_and_parent("adm-cert", updated.orgTree)
    assert found is not None and found.node.position is not None

    reparented = service.reparent("adm-cert", "jefe-gestion")
    moved = find_node_and_parent("adm-cert", reparented.orgTree)
    assert moved is not None and moved.node.position is None
