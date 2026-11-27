"""Configuración de motor SQLAlchemy y sesiones parametrizadas."""

from __future__ import annotations

from pathlib import Path

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool


class Base(DeclarativeBase):
    """Clase base declarativa para modelos ORM."""


def _enable_sqlite_foreign_keys(dbapi_conn: object, _connection_record: object) -> None:
    cursor = getattr(dbapi_conn, "cursor", None)
    if callable(cursor):
        cur = cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()


def create_db_engine(database_url: str) -> Engine:
    """Crea un motor SQLAlchemy asegurando el directorio padre para SQLite."""
    if database_url.startswith("sqlite:///") and ":memory:" not in database_url:
        raw_path = database_url.removeprefix("sqlite:///")
        db_file = Path(raw_path)
        db_file.parent.mkdir(parents=True, exist_ok=True)

    connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    if ":memory:" in database_url:
        engine = create_engine(
            database_url, connect_args=connect_args, poolclass=StaticPool, future=True
        )
    else:
        engine = create_engine(database_url, connect_args=connect_args, future=True)
    if database_url.startswith("sqlite"):
        event.listen(engine, "connect", _enable_sqlite_foreign_keys)
    return engine


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Crea una fábrica de sesiones transaccionales."""
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
