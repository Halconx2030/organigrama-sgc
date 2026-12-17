"""Casos de uso de la aplicación SGC desacoplados de la capa de transporte y UI."""

from __future__ import annotations

from threading import RLock
from typing import Literal

from sgc_orgchart.domain import (
    DEFAULT_META,
    DEFAULT_ORG_DATA,
    UNSET,
    ChartRevisionEntry,
    CompanyProfile,
    CompanyTheme,
    DocumentMeta,
    MultiCompanyWorkspace,
    NodeStyle,
    OrgChartEntry,
    OrgNode,
    RelationType,
    UnsetType,
    add_child_node,
    clear_all_positions,
    create_chart,
    create_chart_from_template,
    create_company,
    delete_chart,
    delete_company,
    delete_node,
    duplicate_chart,
    duplicate_company,
    find_node_and_parent,
    get_active_chart,
    get_active_company,
    move_sibling,
    rename_chart,
    reparent_node,
    set_node_position,
    switch_chart,
    switch_company,
    tree_has_manual_positions,
    update_active_chart_content,
    update_company,
    update_node,
)
from sgc_orgchart.domain.exceptions import EntityNotFoundError
from sgc_orgchart.infrastructure.backups import BackupEntry, BackupManager

from .history import HistoryManager, HistorySnapshot
from .ports import WorkspaceRepository


class WorkspaceServiceContext:
    """Fábrica de servicios con historial y bloqueo compartidos.

    El workspace y la selección viven en cada instancia de servicio. El
    historial y el lock sí son compartidos para conservar Undo/Redo entre
    solicitudes y serializar escrituras concurrentes sobre el repositorio.
    """

    def __init__(
        self,
        repository: WorkspaceRepository,
        backups: BackupManager | None = None,
    ) -> None:
        self.repository = repository
        self.lock = RLock()
        self.history = HistoryManager()
        self.backups = backups

    def create_service(self) -> OrgChartWorkspaceService:
        """Crea una instancia de servicio cargada desde el repositorio."""
        return OrgChartWorkspaceService(
            self.repository,
            history=self.history,
            lock=self.lock,
            backups=self.backups,
        )


class OrgChartWorkspaceService:
    """Orquesta dominio, historial Undo/Redo y persistencia transaccional."""

    def __init__(
        self,
        repository: WorkspaceRepository,
        *,
        history: HistoryManager | None = None,
        lock: RLock | None = None,
        backups: BackupManager | None = None,
    ) -> None:
        self._repo = repository
        self._history = history or HistoryManager()
        self._lock = lock or RLock()
        self._backups = backups
        self._workspace = self._repo.load_workspace()
        self._selected_node_id = self._resolve_initial_selection()
        self._save_status: Literal["saved", "saving", "error"] = "saved"

    @property
    def workspace(self) -> MultiCompanyWorkspace:
        """Retorna el espacio de trabajo actual."""
        return self._workspace

    @property
    def active_company(self) -> CompanyProfile:
        """Retorna la empresa activa."""
        return get_active_company(self._workspace)

    @property
    def active_chart(self) -> OrgChartEntry:
        """Retorna el organigrama activo."""
        return get_active_chart(self._workspace)

    @property
    def selected_node_id(self) -> str:
        """Retorna el identificador del nodo actualmente seleccionado."""
        return self._selected_node_id

    @property
    def save_status(self) -> Literal["saved", "saving", "error"]:
        """Retorna el último estado de persistencia del workspace."""
        return self._save_status

    @property
    def can_undo(self) -> bool:
        """Indica si hay pasos disponibles para deshacer en el organigrama activo."""
        return self._history.can_undo(self.active_chart.chartId)

    @property
    def can_redo(self) -> bool:
        """Indica si hay pasos disponibles para rehacer en el organigrama activo."""
        return self._history.can_redo(self.active_chart.chartId)

    # ------------------------------------------------------------------
    # Lecturas puras: no cambian el contexto activo ni escriben en la BD.
    # ------------------------------------------------------------------
    def get_company(self, company_id: str) -> CompanyProfile:
        """Obtiene una empresa sin modificar la empresa activa."""
        with self._lock:
            for company in self._workspace.companies:
                if company.companyId == company_id:
                    return company
        raise EntityNotFoundError("Empresa no encontrada.")

    def get_chart(self, company_id: str, chart_id: str) -> OrgChartEntry:
        """Obtiene un organigrama de una empresa sin modificar el contexto activo."""
        company = self.get_company(company_id)
        with self._lock:
            for chart in company.charts:
                if chart.chartId == chart_id:
                    return chart
        raise EntityNotFoundError("Organigrama no encontrado.")

    def charts_for_company(self, company_id: str) -> tuple[OrgChartEntry, ...]:
        """Lista los organigramas de una empresa sin activar el contexto."""
        return self.get_company(company_id).charts

    def export_context(
        self, company_id: str, chart_id: str
    ) -> tuple[CompanyProfile, OrgChartEntry]:
        """Resuelve empresa y organigrama para una exportación de solo lectura."""
        return self.get_company(company_id), self.get_chart(company_id, chart_id)

    def select_node(self, node_id: str) -> None:
        """Selecciona un nodo si existe en el organigrama activo."""
        with self._lock:
            if find_node_and_parent(node_id, self.active_chart.orgTree) is not None:
                self._selected_node_id = node_id

    def update_selected_node(
        self,
        title: str | None = None,
        style: NodeStyle | None = None,
        relation_type: RelationType | None = None,
        record_undo: bool = True,
        holder: str | None | UnsetType = UNSET,
        positions: int | None | UnsetType = UNSET,
        vacancies: int | None | UnsetType = UNSET,
    ) -> OrgChartEntry:
        """Actualiza el nodo seleccionado y persiste el cambio."""
        with self._lock:
            chart = self.active_chart
            next_tree = update_node(
                chart.orgTree,
                self._selected_node_id,
                title=title,
                style=style,
                relation_type=relation_type,
                holder=holder,
                positions=positions,
                vacancies=vacancies,
            )
            if record_undo:
                self._push_snapshot()
            return self._commit_chart_change(next_tree, chart.docMeta)

    def move_selected_sibling(self, direction: int) -> OrgChartEntry:
        """Mueve el nodo seleccionado entre sus hermanos del mismo tipo."""
        with self._lock:
            chart = self.active_chart
            next_tree = move_sibling(chart.orgTree, self._selected_node_id, direction)
            self._push_snapshot()
            return self._commit_chart_change(next_tree, chart.docMeta)

    def move_node_position(self, node_id: str, x: float, y: float) -> OrgChartEntry:
        """Guarda una posición manual (centro X, borde superior Y) para un nodo."""
        with self._lock:
            chart = self.active_chart
            next_tree = set_node_position(chart.orgTree, node_id, x, y)
            self._push_snapshot()
            self._selected_node_id = node_id
            return self._commit_chart_change(next_tree, chart.docMeta)

    def reset_node_positions(self) -> OrgChartEntry:
        """Elimina todas las posiciones manuales para volver al auto-layout."""
        with self._lock:
            chart = self.active_chart
            if not tree_has_manual_positions(chart.orgTree):
                return chart
            next_tree = clear_all_positions(chart.orgTree)
            self._push_snapshot()
            return self._commit_chart_change(next_tree, chart.docMeta)

    def reparent(self, node_id: str, new_parent_id: str) -> OrgChartEntry:
        """Reasigna un cargo a otro superior directo."""
        with self._lock:
            chart = self.active_chart
            next_tree = reparent_node(chart.orgTree, node_id, new_parent_id)
            self._push_snapshot()
            self._selected_node_id = node_id
            return self._commit_chart_change(next_tree, chart.docMeta)

    def add_child(self, relation_type: RelationType) -> OrgChartEntry:
        """Agrega un subordinado directo o staff lateral bajo el nodo seleccionado."""
        with self._lock:
            chart = self.active_chart
            next_tree, new_id = add_child_node(chart.orgTree, self._selected_node_id, relation_type)
            self._push_snapshot()
            self._selected_node_id = new_id
            return self._commit_chart_change(next_tree, chart.docMeta)

    def delete_selected_node(self) -> OrgChartEntry:
        """Elimina el nodo seleccionado y su rama dependiente."""
        with self._lock:
            chart = self.active_chart
            next_tree, parent_id = delete_node(chart.orgTree, self._selected_node_id)
            self._push_snapshot()
            self._selected_node_id = parent_id
            return self._commit_chart_change(next_tree, chart.docMeta)

    def update_meta(self, next_meta: DocumentMeta) -> OrgChartEntry:
        """Actualiza los metadatos SGC y control de cambios del organigrama activo."""
        with self._lock:
            chart = self.active_chart
            self._push_snapshot()
            return self._commit_chart_change(chart.orgTree, next_meta)

    def reset_active_chart(self) -> OrgChartEntry:
        """Restaura el organigrama activo a la estructura SGC base conservando branding."""
        with self._lock:
            company = self.active_company
            self._create_backup("before-reset")
            self._push_snapshot()
            reset_meta = DEFAULT_META.model_copy(
                update={
                    "logo": company.defaultLogoText or DEFAULT_META.logo,
                    "logoImage": company.defaultLogoImage,
                }
            )
            self._selected_node_id = "sub-operaciones"
            entry = self._commit_chart_change(DEFAULT_ORG_DATA, reset_meta)
            self._selected_node_id = self._resolve_initial_selection()
            return entry

    def undo(self) -> bool:
        """Deshace el último cambio del organigrama activo."""
        with self._lock:
            chart = self.active_chart
            previous = self._history.undo(
                chart.chartId,
                HistorySnapshot(
                    org_tree=chart.orgTree,
                    doc_meta=chart.docMeta,
                    selected_node_id=self._selected_node_id,
                ),
            )
            if previous is None:
                return False
            self._selected_node_id = (
                previous.selected_node_id
                if find_node_and_parent(previous.selected_node_id, previous.org_tree) is not None
                else previous.org_tree.id
            )
            self._commit_chart_change(previous.org_tree, previous.doc_meta)
            return True

    def redo(self) -> bool:
        """Rehace el último cambio deshecho del organigrama activo."""
        with self._lock:
            chart = self.active_chart
            next_snap = self._history.redo(
                chart.chartId,
                HistorySnapshot(
                    org_tree=chart.orgTree,
                    doc_meta=chart.docMeta,
                    selected_node_id=self._selected_node_id,
                ),
            )
            if next_snap is None:
                return False
            self._selected_node_id = (
                next_snap.selected_node_id
                if find_node_and_parent(next_snap.selected_node_id, next_snap.org_tree) is not None
                else next_snap.org_tree.id
            )
            self._commit_chart_change(next_snap.org_tree, next_snap.doc_meta)
            return True

    def create_company_profile(
        self,
        name: str,
        tax_id: str = "",
        default_logo_text: str | None = None,
        default_logo_image: str = "",
        theme: CompanyTheme | None = None,
    ) -> CompanyProfile:
        """Crea y activa una nueva empresa aislada."""
        with self._lock:
            self._workspace = create_company(
                self._workspace,
                name=name,
                tax_id=tax_id,
                default_logo_text=default_logo_text,
                default_logo_image=default_logo_image,
                theme=theme,
            )
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self.active_company

    def update_company_profile(
        self,
        company_id: str,
        name: str | None = None,
        tax_id: str | None = None,
        default_logo_text: str | None = None,
        default_logo_image: str | None = None,
        theme: CompanyTheme | None = None,
    ) -> CompanyProfile:
        """Actualiza los datos corporativos de una empresa."""
        with self._lock:
            self._workspace = update_company(
                self._workspace,
                company_id=company_id,
                name=name,
                tax_id=tax_id,
                default_logo_text=default_logo_text,
                default_logo_image=default_logo_image,
                theme=theme,
            )
            self._persist_workspace()
            return next(c for c in self._workspace.companies if c.companyId == company_id)

    def delete_company_profile(self, company_id: str) -> None:
        """Elimina una empresa existente y limpia el historial de sus organigramas."""
        with self._lock:
            company = self.get_company(company_id)
            self._workspace = delete_company(self._workspace, company_id)
            for chart in company.charts:
                self._history.clear_chart(chart.chartId)
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()

    def select_company(self, company_id: str) -> CompanyProfile:
        """Cambia la empresa activa."""
        with self._lock:
            self._workspace = switch_company(self._workspace, company_id)
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self.active_company

    def select_chart(self, chart_id: str) -> OrgChartEntry:
        """Cambia el organigrama activo dentro de la empresa actual."""
        with self._lock:
            self._workspace = switch_chart(self._workspace, chart_id)
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self.active_chart

    def create_chart_entry(
        self,
        name: str,
        base_tree: OrgNode | None = None,
        base_meta: DocumentMeta | None = None,
    ) -> OrgChartEntry:
        """Crea un nuevo organigrama en la empresa activa."""
        with self._lock:
            self._workspace = create_chart(
                self._workspace, name, base_tree=base_tree, base_meta=base_meta
            )
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self.active_chart

    def duplicate_chart_entry(self, chart_id: str) -> OrgChartEntry:
        """Duplica un organigrama dentro de la empresa activa."""
        with self._lock:
            self._workspace = duplicate_chart(self._workspace, chart_id)
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self.active_chart

    def create_chart_from_template_entry(
        self, template_id: str, name: str | None = None
    ) -> OrgChartEntry:
        """Crea un organigrama en la empresa activa desde una plantilla de industria."""
        with self._lock:
            self._workspace = create_chart_from_template(self._workspace, template_id, name)
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self.active_chart

    def duplicate_company_profile(self, company_id: str) -> CompanyProfile:
        """Duplica una empresa completa con sus organigramas e IDs nuevos."""
        with self._lock:
            self._workspace = duplicate_company(self._workspace, company_id)
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self.active_company

    def rename_chart_entry(self, chart_id: str, new_name: str) -> OrgChartEntry:
        """Renombra un organigrama dentro de la empresa activa."""
        with self._lock:
            self._workspace = rename_chart(self._workspace, chart_id, new_name)
            self._persist_workspace()
            return self.active_chart

    def delete_chart_entry(self, chart_id: str) -> None:
        """Elimina un organigrama de la empresa activa."""
        with self._lock:
            self._workspace = delete_chart(self._workspace, chart_id)
            self._history.clear_chart(chart_id)
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()

    def replace_workspace(self, next_workspace: MultiCompanyWorkspace) -> MultiCompanyWorkspace:
        """Reemplaza el workspace completo (ej. importación JSON v2/v1)."""
        with self._lock:
            self._create_backup("before-import")
            self._workspace = next_workspace
            self._history.clear_all()
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self._workspace

    def list_chart_revisions(
        self, company_id: str, chart_id: str
    ) -> tuple[ChartRevisionEntry, ...]:
        """Lista las revisiones persistidas de un organigrama (solo lectura)."""
        return self._repo.list_chart_revisions(company_id, chart_id)

    def restore_revision(self, revision_id: int) -> OrgChartEntry:
        """Restaura el snapshot de una revisión del organigrama activo conservando Undo."""
        with self._lock:
            company = self.active_company
            chart = self.active_chart
            revision = self._repo.get_chart_revision(
                company.companyId, chart.chartId, revision_id
            )
            if revision is None or revision.orgTree is None or revision.docMeta is None:
                raise EntityNotFoundError(f"Revisión no encontrada: {revision_id}")
            self._push_snapshot()
            self._selected_node_id = revision.orgTree.id
            return self._commit_chart_change(revision.orgTree, revision.docMeta)

    def replace_active_chart(
        self, org_tree: OrgNode, doc_meta: DocumentMeta | None = None
    ) -> OrgChartEntry:
        """Reemplaza el contenido del organigrama activo."""
        with self._lock:
            current = self.active_chart
            self._create_backup("before-replace")
            self._push_snapshot()
            self._selected_node_id = org_tree.id
            return self._commit_chart_change(org_tree, doc_meta or current.docMeta)

    def _create_backup(self, reason: str) -> None:
        if self._backups is None:
            return
        try:
            self._backups.create_backup(self._workspace, reason)
        except OSError:
            return

    def list_backups(self) -> tuple[BackupEntry, ...]:
        """Lista los respaldos automáticos disponibles del espacio actual."""
        return self._backups.list_backups() if self._backups is not None else ()

    def read_backup(self, backup_id: str) -> bytes | None:
        """Lee los bytes crudos de un respaldo para descarga."""
        return self._backups.read_backup(backup_id) if self._backups is not None else None

    def restore_backup(self, backup_id: str) -> MultiCompanyWorkspace:
        """Restaura un respaldo automático rotativo conservando una copia previa."""
        with self._lock:
            if self._backups is None:
                raise EntityNotFoundError("Respaldo no encontrado.")
            workspace = self._backups.load_workspace(backup_id)
            if workspace is None:
                raise EntityNotFoundError("Respaldo no encontrado.")
            self._create_backup("before-restore")
            self._workspace = workspace
            self._history.clear_all()
            self._selected_node_id = self._resolve_initial_selection()
            self._persist_workspace()
            return self._workspace

    def _persist_workspace(self) -> None:
        self._save_status = "saving"
        try:
            self._repo.save_workspace(self._workspace)
        except Exception:
            self._save_status = "error"
            raise
        self._save_status = "saved"

    def _push_snapshot(self) -> None:
        chart = self.active_chart
        self._history.push_snapshot(
            chart.chartId,
            HistorySnapshot(
                org_tree=chart.orgTree,
                doc_meta=chart.docMeta,
                selected_node_id=self._selected_node_id,
            ),
        )

    def _commit_chart_change(self, org_tree: OrgNode, doc_meta: DocumentMeta) -> OrgChartEntry:
        self._workspace = update_active_chart_content(self._workspace, org_tree, doc_meta)
        self._persist_workspace()
        return self.active_chart

    def _resolve_initial_selection(self) -> str:
        tree = self.active_chart.orgTree
        if find_node_and_parent("sub-operaciones", tree) is not None:
            return "sub-operaciones"
        return tree.id
