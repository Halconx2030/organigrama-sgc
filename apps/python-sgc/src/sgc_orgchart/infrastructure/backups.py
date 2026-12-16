"""Respaldos automáticos rotativos del espacio multi-empresa en disco local."""

from __future__ import annotations

import json
import re
import tempfile
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from sgc_orgchart.domain import MultiCompanyWorkspace

BACKUP_PREFIX = "backup-"
BACKUP_SUFFIX = ".json"
DEFAULT_MAX_BACKUPS = 5
_BACKUP_ID_RE = re.compile(r"^[A-Za-z0-9._-]+$")


@dataclass(frozen=True)
class BackupEntry:
    """Metadatos de un respaldo automático disponible para restaurar o descargar."""

    backup_id: str
    filename: str
    created_at: str
    reason: str
    size_bytes: int
    path: Path


def resolve_backup_dir(
    backup_dir: str,
    database_url: str,
) -> Path:
    """Determina la carpeta de respaldos: configuración, junto a SQLite o data/backups."""
    configured = backup_dir.strip()
    if configured:
        return Path(configured)
    if database_url.startswith("sqlite:///"):
        raw_path = database_url.removeprefix("sqlite:///")
        if raw_path and raw_path != ":memory:":
            return Path(raw_path).parent / "backups"
        return Path(tempfile.gettempdir()) / "sgc-orgchart-backups"
    return Path("data") / "backups"


class BackupManager:
    """Crea, lista y rota copias JSON completas del workspace (máximo 5 por defecto)."""

    def __init__(self, backup_dir: Path | str, max_backups: int = DEFAULT_MAX_BACKUPS) -> None:
        self.directory = Path(backup_dir)
        self.max_backups = max(1, max_backups)

    def ensure_dir(self) -> Path:
        """Crea la carpeta de respaldos si no existe."""
        self.directory.mkdir(parents=True, exist_ok=True)
        return self.directory

    def create_backup(
        self, workspace: MultiCompanyWorkspace, reason: str = "manual"
    ) -> BackupEntry:
        """Guarda un respaldo atómico y elimina los más antiguos sobre el límite."""
        self.ensure_dir()
        now = datetime.now(UTC)
        safe_reason = re.sub(r"[^a-z0-9-]", "-", reason.lower())[:32] or "manual"
        backup_id = f"{BACKUP_PREFIX}{now.strftime('%Y%m%d-%H%M%S-%f')}-{safe_reason}"
        destination = self.directory / f"{backup_id}{BACKUP_SUFFIX}"
        payload = workspace.model_dump_json(indent=2, exclude_none=True)
        temp_path = destination.with_suffix(".tmp")
        temp_path.write_text(payload, encoding="utf-8")
        temp_path.replace(destination)
        self.prune()
        return self._entry_from_path(destination, now.isoformat(), reason)

    def prune(self) -> None:
        """Conserva únicamente los respaldos más recientes hasta max_backups."""
        paths = self._backup_paths()
        keep_from = max(0, len(paths) - self.max_backups)
        for stale in paths[:keep_from]:
            stale.unlink(missing_ok=True)

    def list_backups(self) -> tuple[BackupEntry, ...]:
        """Lista los respaldos del más reciente al más antiguo."""
        entries: list[BackupEntry] = []
        for path in reversed(self._backup_paths()):
            stat = path.stat()
            created_at = datetime.fromtimestamp(stat.st_mtime, tz=UTC).isoformat()
            reason = self._reason_from_name(path.stem)
            entries.append(self._entry_from_path(path, created_at, reason))
        return tuple(entries)

    def resolve_path(self, backup_id: str) -> Path | None:
        """Resuelve un id de respaldo de forma segura sin permitir rutas externas."""
        if not backup_id or not _BACKUP_ID_RE.match(backup_id):
            return None
        if backup_id.endswith(BACKUP_SUFFIX):
            backup_id = backup_id.removesuffix(BACKUP_SUFFIX)
        candidate = (self.directory / f"{backup_id}{BACKUP_SUFFIX}").resolve()
        try:
            candidate.relative_to(self.directory.resolve())
        except ValueError:
            return None
        return candidate if candidate.is_file() else None

    def read_backup(self, backup_id: str) -> bytes | None:
        """Devuelve los bytes crudos de un respaldo o None si no existe."""
        path = self.resolve_path(backup_id)
        if path is None:
            return None
        return path.read_bytes()

    def load_workspace(self, backup_id: str) -> MultiCompanyWorkspace | None:
        """Carga y valida un respaldo como workspace multi-empresa."""
        path = self.resolve_path(backup_id)
        if path is None:
            return None
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            return MultiCompanyWorkspace.model_validate(raw)
        except (OSError, ValueError):
            return None

    def _backup_paths(self) -> list[Path]:
        if not self.directory.is_dir():
            return []
        return sorted(
            path
            for path in self.directory.glob(f"{BACKUP_PREFIX}*{BACKUP_SUFFIX}")
            if path.is_file()
        )

    @staticmethod
    def _reason_from_name(stem: str) -> str:
        parts = stem.removeprefix(BACKUP_PREFIX).split("-")
        reason = "-".join(parts[3:]) if len(parts) >= 4 else ""
        return reason or "manual"

    @staticmethod
    def _entry_from_path(path: Path, created_at: str, reason: str) -> BackupEntry:
        return BackupEntry(
            backup_id=path.stem,
            filename=path.name,
            created_at=created_at,
            reason=reason,
            size_bytes=path.stat().st_size,
            path=path,
        )
