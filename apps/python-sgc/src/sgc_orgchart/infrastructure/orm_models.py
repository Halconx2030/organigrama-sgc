"""Modelos ORM relacionales con aislamiento multi-empresa por company_id."""

from __future__ import annotations

from sqlalchemy import Boolean, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class WorkspaceStateRow(Base):
    """Puntero global de empresa y organigrama activo."""

    __tablename__ = "workspace_state"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    active_company_id: Mapped[str] = mapped_column(String(80), nullable=False)
    active_chart_id: Mapped[str] = mapped_column(String(80), nullable=False)


class CompanyRow(Base):
    """Tabla de empresas con branding y tema SGC aislado."""

    __tablename__ = "companies"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    tax_id: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    logo_text: Mapped[str] = mapped_column(String(200), nullable=False)
    logo_image: Mapped[str] = mapped_column(Text, nullable=False, default="")
    theme_primary: Mapped[str] = mapped_column(String(16), nullable=False)
    theme_highlight: Mapped[str] = mapped_column(String(16), nullable=False)
    theme_soft: Mapped[str] = mapped_column(String(16), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    charts: Mapped[list[OrgChartRow]] = relationship(
        back_populates="company",
        cascade="all, delete-orphan",
        order_by="OrgChartRow.updated_at",
    )


class OrgChartRow(Base):
    """Organigrama SGC indexado por company_id."""

    __tablename__ = "org_charts"
    __table_args__ = (Index("ix_org_charts_company_id", "company_id"),)

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    company_id: Mapped[str] = mapped_column(
        String(80),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    org_tree_json: Mapped[str] = mapped_column(Text, nullable=False)
    doc_meta_json: Mapped[str] = mapped_column(Text, nullable=False)

    company: Mapped[CompanyRow] = relationship(back_populates="charts")
    revisions: Mapped[list[ChartRevisionRow]] = relationship(
        back_populates="chart",
        cascade="all, delete-orphan",
    )


class ChartRevisionRow(Base):
    """Historial de revisiones persistidas por organigrama y empresa."""

    __tablename__ = "chart_revisions"
    __table_args__ = (Index("ix_chart_revisions_company_chart", "company_id", "chart_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    company_id: Mapped[str] = mapped_column(
        String(80),
        ForeignKey("companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    chart_id: Mapped[str] = mapped_column(
        String(80),
        ForeignKey("org_charts.id", ondelete="CASCADE"),
        nullable=False,
    )
    version: Mapped[str] = mapped_column(String(32), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    responsible: Mapped[str] = mapped_column(String(120), nullable=False)
    revision_date: Mapped[str] = mapped_column(String(64), nullable=False)
    org_tree_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    doc_meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    chart: Mapped[OrgChartRow] = relationship(back_populates="revisions")
