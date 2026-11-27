"""Casos de uso de la aplicación SGC desacoplados de la capa de transporte y UI."""

from __future__ import annotations

from sgc_orgchart.domain import (
    DEFAULT_META,
    DEFAULT_ORG_DATA,
    CompanyProfile,
    CompanyTheme,
    DocumentMeta,
    MultiCompanyWorkspace,
    NodeStyle,
    OrgChartEntry,
    OrgNode,
    RelationType,
    add_child_node,
    create_chart,
    create_company,
    delete_chart,
    delete_company,
    delete_node,
    duplicate_chart,
    find_node_and_parent,
    get_active_chart,
    get_active_company,
    move_sibling,
    rename_chart,
    reparent_node,
    switch_chart,
    switch_company,
    update_active_chart_content,
    update_company,
    update_node,
)

from .history import HistoryManager, HistorySnapshot
from .ports import WorkspaceRepository


class OrgChartWorkspaceService:
    """Orquesta dominio, historial Undo/Redo y persistencia transaccional."""

    def __init__(self, repository: WorkspaceRepository) -> None:
        self._repo = repository
        self._history = HistoryManager()
        self._workspace = self._repo.load_workspace()
        self._selected_node_id = self._resolve_initial_selection()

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
    def can_undo(self) -> bool:
        """Indica si hay pasos disponibles para deshacer en el organigrama activo."""
        return self._history.can_undo(self.active_chart.chartId)

    @property
    def can_redo(self) -> bool:
        """Indica si hay pasos disponibles para rehacer en el organigrama activo."""
        return self._history.can_redo(self.active_chart.chartId)

    def select_node(self, node_id: str) -> None:
        """Selecciona un nodo si existe en el organigrama activo."""
        if find_node_and_parent(node_id, self.active_chart.orgTree) is not None:
            self._selected_node_id = node_id

    def update_selected_node(
        self,
        title: str | None = None,
        style: NodeStyle | None = None,
        relation_type: RelationType | None = None,
        record_undo: bool = True,
    ) -> OrgChartEntry:
        """Actualiza el nodo seleccionado y persiste el cambio."""
        chart = self.active_chart
        next_tree = update_node(
            chart.orgTree,
            self._selected_node_id,
            title=title,
            style=style,
            relation_type=relation_type,
        )
        if record_undo:
            self._push_snapshot()
        return self._commit_chart_change(next_tree, chart.docMeta)

    def move_selected_sibling(self, direction: int) -> OrgChartEntry:
        """Mueve el nodo seleccionado entre sus hermanos del mismo tipo."""
        chart = self.active_chart
        next_tree = move_sibling(chart.orgTree, self._selected_node_id, direction)
        self._push_snapshot()
        return self._commit_chart_change(next_tree, chart.docMeta)

    def reparent(self, node_id: str, new_parent_id: str) -> OrgChartEntry:
        """Reasigna un cargo a otro superior directo."""
        chart = self.active_chart
        next_tree = reparent_node(chart.orgTree, node_id, new_parent_id)
        self._push_snapshot()
        self._selected_node_id = node_id
        return self._commit_chart_change(next_tree, chart.docMeta)

    def add_child(self, relation_type: RelationType) -> OrgChartEntry:
        """Agrega un subordinado directo o staff lateral bajo el nodo seleccionado."""
        chart = self.active_chart
        next_tree, new_id = add_child_node(chart.orgTree, self._selected_node_id, relation_type)
        self._push_snapshot()
        self._selected_node_id = new_id
        return self._commit_chart_change(next_tree, chart.docMeta)

    def delete_selected_node(self) -> OrgChartEntry:
        """Elimina el nodo seleccionado y su rama dependiente."""
        chart = self.active_chart
        next_tree, parent_id = delete_node(chart.orgTree, self._selected_node_id)
        self._push_snapshot()
        self._selected_node_id = parent_id
        return self._commit_chart_change(next_tree, chart.docMeta)

    def update_meta(self, next_meta: DocumentMeta) -> OrgChartEntry:
        """Actualiza los metadatos SGC y control de cambios del organigrama activo."""
        chart = self.active_chart
        self._push_snapshot()
        return self._commit_chart_change(chart.orgTree, next_meta)

    def reset_active_chart(self) -> OrgChartEntry:
        """Restaura el organigrama activo a la estructura SGC base conservando branding."""
        company = self.active_company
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
        self._workspace = create_company(
            self._workspace,
            name=name,
            tax_id=tax_id,
            default_logo_text=default_logo_text,
            default_logo_image=default_logo_image,
            theme=theme,
        )
        self._selected_node_id = self._resolve_initial_selection()
        self._repo.save_workspace(self._workspace)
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
        self._workspace = update_company(
            self._workspace,
            company_id=company_id,
            name=name,
            tax_id=tax_id,
            default_logo_text=default_logo_text,
            default_logo_image=default_logo_image,
            theme=theme,
        )
        self._repo.save_workspace(self._workspace)
        return next(c for c in self._workspace.companies if c.companyId == company_id)

    def delete_company_profile(self, company_id: str) -> None:
        """Elimina una empresa existente."""
        self._workspace = delete_company(self._workspace, company_id)
        self._selected_node_id = self._resolve_initial_selection()
        self._repo.save_workspace(self._workspace)

    def select_company(self, company_id: str) -> CompanyProfile:
        """Cambia la empresa activa."""
        self._workspace = switch_company(self._workspace, company_id)
        self._selected_node_id = self._resolve_initial_selection()
        self._repo.save_workspace(self._workspace)
        return self.active_company

    def select_chart(self, chart_id: str) -> OrgChartEntry:
        """Cambia el organigrama activo dentro de la empresa actual."""
        self._workspace = switch_chart(self._workspace, chart_id)
        self._selected_node_id = self._resolve_initial_selection()
        self._repo.save_workspace(self._workspace)
        return self.active_chart

    def create_chart_entry(
        self,
        name: str,
        base_tree: OrgNode | None = None,
        base_meta: DocumentMeta | None = None,
    ) -> OrgChartEntry:
        """Crea un nuevo organigrama en la empresa activa."""
        self._workspace = create_chart(
            self._workspace, name, base_tree=base_tree, base_meta=base_meta
        )
        self._selected_node_id = self._resolve_initial_selection()
        self._repo.save_workspace(self._workspace)
        return self.active_chart

    def duplicate_chart_entry(self, chart_id: str) -> OrgChartEntry:
        """Duplica un organigrama dentro de la empresa activa."""
        self._workspace = duplicate_chart(self._workspace, chart_id)
        self._selected_node_id = self._resolve_initial_selection()
        self._repo.save_workspace(self._workspace)
        return self.active_chart

    def rename_chart_entry(self, chart_id: str, new_name: str) -> OrgChartEntry:
        """Renombra un organigrama dentro de la empresa activa."""
        self._workspace = rename_chart(self._workspace, chart_id, new_name)
        self._repo.save_workspace(self._workspace)
        return self.active_chart

    def delete_chart_entry(self, chart_id: str) -> None:
        """Elimina un organigrama de la empresa activa."""
        self._workspace = delete_chart(self._workspace, chart_id)
        self._history.clear_chart(chart_id)
        self._selected_node_id = self._resolve_initial_selection()
        self._repo.save_workspace(self._workspace)

    def replace_workspace(self, next_workspace: MultiCompanyWorkspace) -> MultiCompanyWorkspace:
        """Reemplaza el workspace completo (ej. importación JSON v2/v1)."""
        self._workspace = next_workspace
        self._selected_node_id = self._resolve_initial_selection()
        self._repo.save_workspace(self._workspace)
        return self._workspace

    def replace_active_chart(
        self, org_tree: OrgNode, doc_meta: DocumentMeta | None = None
    ) -> OrgChartEntry:
        """Reemplaza el contenido del organigrama activo."""
        current = self.active_chart
        self._push_snapshot()
        self._selected_node_id = org_tree.id
        return self._commit_chart_change(org_tree, doc_meta or current.docMeta)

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
        self._repo.save_workspace(self._workspace)
        return self.active_chart

    def _resolve_initial_selection(self) -> str:
        tree = self.active_chart.orgTree
        if find_node_and_parent("sub-operaciones", tree) is not None:
            return "sub-operaciones"
        return tree.id
