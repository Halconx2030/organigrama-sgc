"""Benchmark opcional (slow) de layout y PDF para un organigrama de 301 nodos."""

from __future__ import annotations

import time

import pytest

from sgc_orgchart.domain import DEFAULT_META, OrgNode
from sgc_orgchart.exporters import export_to_pdf
from sgc_orgchart.layout import compute_layout, paginate_tree


def _build_wide_tree(departments: int = 15, teams_per_department: int = 20) -> OrgNode:
    dept_nodes = []
    for dept_idx in range(departments):
        team_nodes = tuple(
            OrgNode(
                id=f"bench-team-{dept_idx}-{team_idx}",
                title=f"EQUIPO {dept_idx}-{team_idx}",
                style="soft",
                type="line",
            )
            for team_idx in range(teams_per_department)
        )
        dept_nodes.append(
            OrgNode(
                id=f"bench-dept-{dept_idx}",
                title=f"GERENCIA {dept_idx}",
                holder=f"Titular {dept_idx}",
                positions=2,
                vacancies=1,
                children=team_nodes,
            )
        )
    return OrgNode(id="bench-root", title="GERENTE GENERAL", children=tuple(dept_nodes))


@pytest.mark.slow
def test_layout_and_pdf_performance_300_nodes() -> None:
    tree = _build_wide_tree()
    start = time.perf_counter()
    layout = compute_layout(tree)
    layout_ms = (time.perf_counter() - start) * 1000.0

    start = time.perf_counter()
    pages = paginate_tree(tree)
    pages_ms = (time.perf_counter() - start) * 1000.0

    start = time.perf_counter()
    pdf_bytes = export_to_pdf(tree, DEFAULT_META)
    pdf_ms = (time.perf_counter() - start) * 1000.0

    print(
        f"BENCH 301 nodos: layout={layout_ms:.1f}ms paginas={pages_ms:.1f}ms "
        f"pdf={pdf_ms:.1f}ms paginas={len(pages)} bytes={len(pdf_bytes)}"
    )
    assert layout.root.id == "bench-root"
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pages) >= 1
    assert layout_ms < 5000.0
    assert pdf_ms < 30000.0
