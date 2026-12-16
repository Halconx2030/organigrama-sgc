"""Pruebas de render SVG de titular, dotación y vacantes (paridad Web)."""

from __future__ import annotations

from sgc_orgchart.domain import normalize_tree
from sgc_orgchart.layout import build_org_chart_svg


def _render(raw: dict[str, object]) -> str:
    tree = normalize_tree(raw)
    assert tree is not None
    svg, _layout = build_org_chart_svg(tree, standalone=True)
    return svg


def test_svg_renders_holder_truncated_and_badge() -> None:
    svg = _render(
        {
            "id": "root",
            "title": "GERENTE GENERAL",
            "holder": "María José Muñoz Rojas",
            "positions": 3,
            "vacancies": 1,
        }
    )
    assert '<text class="org-subtitle"' in svg
    assert "María José Muño…" in svg
    assert '<text class="org-badge"' in svg
    assert ">2/3<" in svg
    assert 'class="org-subtitle org-subtitle-vacancy"' not in svg
    assert 'class="node-group node-vacancy"' in svg
    assert "· 2/3 ocupados" in svg


def test_svg_keeps_holder_without_truncation_when_16_chars() -> None:
    svg = _render(
        {
            "id": "root",
            "title": "GERENTE GENERAL",
            "holder": "María José Muñoz",
        }
    )
    assert "María José Muñoz</text>" in svg
    assert "…" not in svg


def test_svg_renders_vacante_and_vacancy_class() -> None:
    svg = _render(
        {
            "id": "root",
            "title": "GERENTE GENERAL",
            "positions": 2,
            "vacancies": 2,
        }
    )
    assert 'class="org-subtitle org-subtitle-vacancy"' in svg
    assert ">Vacante<" in svg
    assert ">0/2<" in svg
    assert 'class="node-group node-vacancy"' in svg
    assert "· 0/2 ocupados" in svg


def test_svg_renders_badge_without_subtitle_and_omits_when_absent() -> None:
    with_badge = _render(
        {
            "id": "root",
            "title": "GERENTE GENERAL",
            "positions": 4,
            "vacancies": 0,
        }
    )
    assert '<text class="org-badge"' in with_badge
    assert ">4/4<" in with_badge
    assert '<text class="org-subtitle"' not in with_badge
    assert "· 4/4 ocupados" in with_badge

    plain = _render({"id": "root", "title": "GERENTE GENERAL"})
    assert '<text class="org-subtitle"' not in plain
    assert '<text class="org-badge"' not in plain
    assert "ocupados" not in plain
