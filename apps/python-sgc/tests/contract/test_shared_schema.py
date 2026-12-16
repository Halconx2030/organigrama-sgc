"""Valida el contrato compartido (F-11) contra los fixtures golden.

Ambas implementaciones (Web TS y Python) consumen
``shared/schemas/sgc-workspace.schema.json`` y ``golden-trees.json``.
Estos tests garantizan que los modelos Pydantic aceptan los mismos datos y
que los fixtures respetan el esquema JSON Schema 2020-12.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError

from sgc_orgchart.domain import (
    TEMPLATE_ORDER,
    create_default_workspace,
    list_templates,
    migrate_v1_to_workspace,
)
from sgc_orgchart.infrastructure.json_io import parse_imported_json

SHARED_DIR = Path(__file__).resolve().parents[4] / "shared" / "schemas"
TEMPLATES_DIR = SHARED_DIR.parent / "templates"
SCHEMA = json.loads((SHARED_DIR / "sgc-workspace.schema.json").read_text(encoding="utf-8"))
GOLDEN = json.loads((SHARED_DIR / "golden-trees.json").read_text(encoding="utf-8"))


def _definition_validator(name: str) -> Draft202012Validator:
    wrapper: dict[str, Any] = {
        "$schema": SCHEMA["$schema"],
        "$defs": SCHEMA["$defs"],
        "$ref": f"#/$defs/{name}",
    }
    return Draft202012Validator(wrapper)


def test_shared_schema_is_valid_and_default_workspace_conforms() -> None:
    Draft202012Validator.check_schema(SCHEMA)
    workspace = create_default_workspace().model_dump(mode="json", exclude_none=True)
    Draft202012Validator(SCHEMA).validate(workspace)


def test_default_and_stress_trees_conform_to_org_node_definition() -> None:
    validator = _definition_validator("OrgNode")
    validator.validate(GOLDEN["defaultTree"])
    validator.validate(GOLDEN["stressTree5Levels"])
    validator.validate(GOLDEN["staffingTree"])
    assert GOLDEN["defaultTree"]["id"] == "root"


def test_default_meta_conforms_to_document_meta_definition() -> None:
    _definition_validator("DocumentMeta").validate(GOLDEN["defaultMeta"])


def test_malformed_tree_is_rejected_by_schema() -> None:
    with pytest.raises(ValidationError):
        _definition_validator("OrgNode").validate(GOLDEN["malformedTree"])


def test_legacy_v1_golden_imports_to_a_valid_v2_workspace() -> None:
    result = parse_imported_json(json.dumps(GOLDEN["legacyV1Doc"]))
    assert result is not None
    kind, payload = result
    assert kind == "chart-v1"
    assert isinstance(payload, tuple)
    tree, meta = payload
    _definition_validator("OrgNode").validate(tree.model_dump(mode="json", exclude_none=True))
    workspace = migrate_v1_to_workspace(
        {
            "orgTree": tree.model_dump(mode="json", exclude_none=True),
            "docMeta": meta.model_dump(mode="json", exclude_none=True),
        }
    )
    assert workspace is not None
    Draft202012Validator(SCHEMA).validate(workspace.model_dump(mode="json", exclude_none=True))


def test_loose_golden_tree_imports_to_a_normalized_tree() -> None:
    result = parse_imported_json(json.dumps(GOLDEN["defaultTree"]))
    assert result is not None
    kind, payload = result
    assert kind == "chart-v1"
    assert isinstance(payload, tuple)
    tree, _meta = payload
    _definition_validator("OrgNode").validate(tree.model_dump(mode="json", exclude_none=True))


def test_industry_templates_conform_to_shared_schema() -> None:
    template_files = sorted(p.name for p in TEMPLATES_DIR.glob("*.json"))
    assert template_files == [f"{template_id}.json" for template_id in sorted(TEMPLATE_ORDER)]
    org_validator = _definition_validator("OrgNode")
    meta_validator = _definition_validator("DocumentMeta")
    for path in TEMPLATES_DIR.glob("*.json"):
        raw = json.loads(path.read_text(encoding="utf-8"))
        assert raw["templateId"] == path.stem
        assert raw["name"]
        assert raw["description"]
        org_validator.validate(raw["orgTree"])
        meta_validator.validate(raw["docMeta"])
    loaded = list_templates()
    assert tuple(template.templateId for template in loaded) == TEMPLATE_ORDER
    for template in loaded:
        org_validator.validate(template.orgTree.model_dump(mode="json", exclude_none=True))
        meta_validator.validate(template.docMeta.model_dump(mode="json", exclude_none=True))
