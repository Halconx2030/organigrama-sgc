"""Migración inicial multi-empresa: companies, org_charts, chart_revisions.

Revision ID: 0001_initial_multi_company
Revises:
Create Date: 2026-11-27
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0001_initial_multi_company"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Crea tablas iniciales con claves foráneas e índices por company_id."""
    op.create_table(
        "workspace_state",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("active_company_id", sa.String(length=80), nullable=False),
        sa.Column("active_chart_id", sa.String(length=80), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "companies",
        sa.Column("id", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("tax_id", sa.String(length=64), nullable=False),
        sa.Column("logo_text", sa.String(length=200), nullable=False),
        sa.Column("logo_image", sa.Text(), nullable=False),
        sa.Column("theme_primary", sa.String(length=16), nullable=False),
        sa.Column("theme_highlight", sa.String(length=16), nullable=False),
        sa.Column("theme_soft", sa.String(length=16), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "org_charts",
        sa.Column("id", sa.String(length=80), nullable=False),
        sa.Column("company_id", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("updated_at", sa.String(length=64), nullable=False),
        sa.Column("org_tree_json", sa.Text(), nullable=False),
        sa.Column("doc_meta_json", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_org_charts_company_id", "org_charts", ["company_id"])
    op.create_table(
        "chart_revisions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("company_id", sa.String(length=80), nullable=False),
        sa.Column("chart_id", sa.String(length=80), nullable=False),
        sa.Column("version", sa.String(length=32), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("responsible", sa.String(length=120), nullable=False),
        sa.Column("revision_date", sa.String(length=64), nullable=False),
        sa.ForeignKeyConstraint(["chart_id"], ["org_charts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_chart_revisions_company_chart", "chart_revisions", ["company_id", "chart_id"]
    )


def downgrade() -> None:
    """Revierte las tablas del esquema multi-empresa."""
    op.drop_index("ix_chart_revisions_company_chart", table_name="chart_revisions")
    op.drop_table("chart_revisions")
    op.drop_index("ix_org_charts_company_id", table_name="org_charts")
    op.drop_table("org_charts")
    op.drop_table("companies")
    op.drop_table("workspace_state")
