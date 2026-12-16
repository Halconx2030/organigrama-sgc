"""Pruebas de plantillas de industria, clonado con IDs nuevos y duplicación."""

from __future__ import annotations

import pytest

from sgc_orgchart.domain import (
    DEFAULT_ORG_DATA,
    TEMPLATE_ORDER,
    EntityNotFoundError,
    OrgNode,
    clone_tree_with_new_ids,
    create_chart_from_template,
    create_default_workspace,
    duplicate_chart,
    duplicate_company,
    get_active_chart,
    get_active_company,
    get_template,
    list_templates,
)
from sgc_orgchart.domain.templates import _templates_dir


def _collect_ids(node: OrgNode, acc: list[str] | None = None) -> list[str]:
    ids = acc if acc is not None else []
    ids.append(node.id)
    for child in node.children:
        _collect_ids(child, ids)
    return ids


def test_list_templates_returns_four_ordered_templates() -> None:
    templates = list_templates()
    assert tuple(t.templateId for t in templates) == TEMPLATE_ORDER
    assert len(templates) == 4
    for template in templates:
        assert template.name
        assert template.description
        assert template.docMeta.logo
        assert template.orgTree.children
    assert get_template("manufactura") is not None
    assert get_template("inexistente") is None
    assert _templates_dir() is not None


def test_list_templates_empty_when_directory_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("sgc_orgchart.domain.templates._templates_dir", lambda: None)
    list_templates.cache_clear()
    try:
        assert list_templates() == ()
    finally:
        monkeypatch.undo()
        list_templates.cache_clear()


def test_clone_tree_with_new_ids_preserves_fields_and_independence() -> None:
    template = get_template("manufactura")
    assert template is not None
    original = template.orgTree
    cloned = clone_tree_with_new_ids(original)

    assert cloned.title == original.title
    assert cloned.holder == original.holder
    assert cloned.positions == original.positions
    assert cloned.vacancies == original.vacancies
    original_ids = _collect_ids(original)
    cloned_ids = _collect_ids(cloned)
    assert len(cloned_ids) == len(original_ids)
    assert set(cloned_ids).isdisjoint(original_ids)
    assert len(set(cloned_ids)) == len(cloned_ids)
    assert cloned is not original
    assert cloned.children[0] is not original.children[0]
    assert cloned.children[0].holder == original.children[0].holder


def test_clone_tree_with_new_ids_avoids_duplicate_generated_ids() -> None:
    calls = {"count": 0}

    def make_id() -> str:
        calls["count"] += 1
        return "dup" if calls["count"] <= 2 else f"n-{calls['count']}"

    cloned = clone_tree_with_new_ids(DEFAULT_ORG_DATA, make_id=make_id)
    ids = _collect_ids(cloned)
    assert ids[0] == "dup"
    assert ids[1] == "n-3"
    assert len(set(ids)) == len(ids)


def test_create_chart_from_template_and_errors() -> None:
    workspace = create_default_workspace()
    updated = create_chart_from_template(workspace, "salud")
    chart = get_active_chart(updated)
    assert chart.name == "Salud"
    assert chart.orgTree.title == "DIRECTOR MÉDICO"
    assert chart.orgTree.holder == "Dr. Esteban Morales"
    assert chart.orgTree.id != "sal-root"
    assert updated.activeChartId == chart.chartId

    named = create_chart_from_template(updated, "retail", "  Tienda Centro  ")
    assert get_active_chart(named).name == "Tienda Centro"

    with pytest.raises(EntityNotFoundError):
        create_chart_from_template(workspace, "no-existe")


def test_duplicate_chart_and_company_clone_ids_and_activate_copy() -> None:
    workspace = create_default_workspace()
    original_chart = get_active_chart(workspace)
    duplicated = duplicate_chart(workspace, original_chart.chartId)
    copied_chart = get_active_chart(duplicated)
    assert copied_chart.name == f"Copia de {original_chart.name}"
    assert copied_chart.chartId != original_chart.chartId
    assert set(_collect_ids(copied_chart.orgTree)).isdisjoint(
        _collect_ids(original_chart.orgTree)
    )

    original_company = get_active_company(duplicated)
    with_copy = duplicate_company(duplicated, original_company.companyId)
    assert len(with_copy.companies) == 2
    new_company = get_active_company(with_copy)
    assert new_company.companyId != original_company.companyId
    assert new_company.name == f"Copia de {original_company.name}"
    assert len(new_company.charts) == len(original_company.charts)
    assert {ch.chartId for ch in new_company.charts}.isdisjoint(
        {ch.chartId for ch in original_company.charts}
    )
    assert with_copy.activeChartId == new_company.charts[0].chartId
    for original, copy in zip(original_company.charts, new_company.charts, strict=True):
        assert set(_collect_ids(copy.orgTree)).isdisjoint(_collect_ids(original.orgTree))

    with pytest.raises(EntityNotFoundError):
        duplicate_company(workspace, "company-fantasma")
