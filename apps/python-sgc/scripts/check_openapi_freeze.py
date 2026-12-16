"""Verifica que openapi.json no haya derivado respecto a la app y coincide con su congelamiento."""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

from sgc_orgchart.api.app import create_api_app
from sgc_orgchart.config import Settings


def main() -> int:
    """Comprueba hash congelado y regeneración exacta del contrato OpenAPI 3.1."""
    root_dir = Path(__file__).resolve().parents[1]
    openapi_path = root_dir / "openapi.json"
    freeze_path = root_dir / "openapi-freeze.json"

    if not openapi_path.is_file() or not freeze_path.is_file():
        print("ERROR: faltan openapi.json u openapi-freeze.json", file=sys.stderr)
        return 1

    frozen_bytes = openapi_path.read_bytes()
    frozen_doc = json.loads(frozen_bytes)
    freeze_doc = json.loads(freeze_path.read_text(encoding="utf-8"))

    if not str(frozen_doc.get("openapi", "")).startswith("3.1"):
        print("ERROR: openapi.json no declara OpenAPI 3.1", file=sys.stderr)
        return 1

    digest = hashlib.sha256(frozen_bytes).hexdigest()
    if digest != freeze_doc.get("sha256"):
        print(
            f"ERROR: hash de openapi.json ({digest}) no coincide con openapi-freeze.json",
            file=sys.stderr,
        )
        return 1

    app = create_api_app(Settings(database_url="sqlite:///:memory:"))
    try:
        fresh_bytes = json.dumps(app.openapi(), indent=2, ensure_ascii=False).encode("utf-8")
    finally:
        app.state.workspace_repo.dispose()
    if fresh_bytes != frozen_bytes:
        print(
            "ERROR: openapi.json derivó respecto a la app; regenera con scripts/freeze_openapi.py",
            file=sys.stderr,
        )
        return 1

    print(f"OpenAPI congelado y en sincronía: {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
