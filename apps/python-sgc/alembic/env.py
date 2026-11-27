"""Entorno Alembic para migraciones reproducibles del esquema SGC."""

from __future__ import annotations

from alembic import context
from sqlalchemy import engine_from_config, pool

from sgc_orgchart.config import get_settings
from sgc_orgchart.infrastructure.database import Base
from sgc_orgchart.infrastructure import orm_models  # noqa: F401

config = context.config
target_metadata = Base.metadata


def _get_url() -> str:
    return get_settings().database_url


def run_migrations_offline() -> None:
    """Ejecuta migraciones en modo offline generando SQL."""
    context.configure(
        url=_get_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Ejecuta migraciones en modo online contra la base de datos configurada."""
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = _get_url()
    connectable = engine_from_config(section, prefix="sqlalchemy.", poolclass=pool.NullPool)
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
