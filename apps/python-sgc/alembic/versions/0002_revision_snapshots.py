"""Añade snapshots estructurales a chart_revisions para comparar y restaurar versiones.

Revision ID: 0002_revision_snapshots
Revises: 0001_initial_multi_company
Create Date: 2026-12-16
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0002_revision_snapshots"
down_revision = "0001_initial_multi_company"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Agrega columnas nullable con el árbol y metadatos de cada revisión."""
    with op.batch_alter_table("chart_revisions") as batch_op:
        batch_op.add_column(sa.Column("org_tree_json", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("doc_meta_json", sa.Text(), nullable=True))


def downgrade() -> None:
    """Elimina las columnas de snapshot de las revisiones."""
    with op.batch_alter_table("chart_revisions") as batch_op:
        batch_op.drop_column("doc_meta_json")
        batch_op.drop_column("org_tree_json")
