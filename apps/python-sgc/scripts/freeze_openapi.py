"""Genera openapi.json (OpenAPI 3.1) y su registro de congelamiento SHA-256."""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path

from sgc_orgchart.api.app import create_api_app
from sgc_orgchart.config import Settings


def main() -> None:
    """Emite openapi.json y openapi-freeze.json en la raíz de apps/python-sgc."""
    root_dir = Path(__file__).resolve().parents[1]
    app = create_api_app(Settings(database_url="sqlite:///:memory:"))
    try:
        schema = app.openapi()
    finally:
        app.state.workspace_repo.dispose()
    openapi_bytes = json.dumps(schema, indent=2, ensure_ascii=False).encode("utf-8")

    openapi_path = root_dir / "openapi.json"
    openapi_path.write_bytes(openapi_bytes)

    digest = hashlib.sha256(openapi_bytes).hexdigest()
    freeze_doc = {
        "openapi_version": schema.get("openapi", "3.1.0"),
        "title": schema.get("info", {}).get("title", ""),
        "version": schema.get("info", {}).get("version", ""),
        "sha256": digest,
        "frozen_at": datetime.now(UTC).isoformat(),
    }
    (root_dir / "openapi-freeze.json").write_text(
        json.dumps(freeze_doc, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"OpenAPI 3.1 congelado: {digest}")


if __name__ == "__main__":
    main()
