"""Contrato compartido del fixture de validación documental entre Web y Python."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from sgc_orgchart.domain import DocumentMeta, OrgNode, validate_chart

SHARED_DIR = Path(__file__).resolve().parents[4] / "shared" / "schemas"
FIXTURE_PATH = SHARED_DIR / "validation-fixtures.json"


def test_fixture_validacion_es_consumido_por_ambos_stacks() -> None:
    data: dict[str, Any] = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    assert data["schemaVersion"] == 1
    names = [case["name"] for case in data["cases"]]
    assert names == [
        "clean",
        "tree-quality",
        "meta-quality",
        "meta-logo-and-versions",
        "meta-image-logo",
    ]
    for case in data["cases"]:
        tree = OrgNode.model_validate(case["orgTree"])
        meta = DocumentMeta.model_validate(case["docMeta"])
        assert validate_chart(tree, meta).to_dict() == case["expected"]
