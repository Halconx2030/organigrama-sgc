"""Diálogo modal de revisión documental del organigrama activo."""

from __future__ import annotations

from collections.abc import Callable

from nicegui import ui

from sgc_orgchart.application.services import OrgChartWorkspaceService
from sgc_orgchart.domain import (
    OrgNode,
    ValidationCode,
    ValidationIssue,
    ValidationReport,
    find_node_and_parent,
    validate_chart,
)

from .dialogs import _open_meta_dialog

CODE_LABELS: dict[ValidationCode, str] = {
    "EMPTY_TITLE": "Título vacío",
    "DUPLICATE_TITLE": "Título duplicado",
    "MISSING_HOLDER": "Titular pendiente",
    "UNFILLED_VACANCIES": "Vacantes sin cubrir",
    "MISSING_META_FIELD": "Metadato obligatorio",
    "MISSING_VERSIONS": "Sin versiones",
    "INCOMPLETE_VERSION": "Versión incompleta",
}


def _plural(count: int, singular: str, plural_label: str) -> str:
    return f"1 {singular}" if count == 1 else f"{count} {plural_label}"


def describe_summary(report: ValidationReport) -> str:
    """Resumen legible de conteos de errores y advertencias."""
    if not report.issues:
        return "Sin observaciones: el organigrama está listo para exportar."
    errors = _plural(report.error_count, "error", "errores")
    warnings = _plural(report.warning_count, "advertencia", "advertencias")
    observations = _plural(len(report.issues), "observación", "observaciones")
    return f"{observations}: {errors} y {warnings}."


def _context_label(issue: ValidationIssue, org_tree: OrgNode) -> str:
    if issue.node_id is not None:
        found = find_node_and_parent(issue.node_id, org_tree)
        title = (found.node.title.strip() if found is not None else "") or "SIN NOMBRE"
        return f"Cargo: {title}"
    return "Control de cambios" if issue.field == "versions" else "Datos SGC"


def _issue_text(issue: ValidationIssue, org_tree: OrgNode) -> str:
    severity = "Error" if issue.severity == "error" else "Advertencia"
    label = CODE_LABELS[issue.code]
    context = _context_label(issue, org_tree)
    return f"{severity} · {label} · {context}: {issue.message}"


def _activate_issue(
    issue: ValidationIssue,
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
    dlg: ui.dialog,
    notify: Callable[[str], None],
) -> None:
    dlg.close()
    if issue.node_id is not None:
        service.select_node(issue.node_id)
        on_refresh()
        notify("Cargo seleccionado en el organigrama")
        return
    _open_meta_dialog(service, on_refresh)


def _issue_handler(
    issue: ValidationIssue,
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
    dlg: ui.dialog,
    notify: Callable[[str], None],
) -> Callable[[], None]:
    def handler() -> None:
        _activate_issue(issue, service, on_refresh, dlg, notify)

    return handler


def _open_review_dialog(
    service: OrgChartWorkspaceService,
    on_refresh: Callable[[], None],
    notify: Callable[[str], None] | None = None,
) -> ValidationReport:
    """Abre el panel de revisión documental y devuelve el reporte mostrado."""
    org_tree = service.active_chart.orgTree
    report = validate_chart(org_tree, service.active_chart.docMeta)
    notify_fn = notify or ui.notify
    with ui.dialog().props('aria-label="Revisar organigrama"') as dlg, ui.card().classes(
        "w-[560px] max-w-full max-h-[85vh] overflow-auto gap-3"
    ):
        ui.label("Revisar organigrama").classes("text-base font-bold text-slate-800")
        ui.label("Calidad documental").classes(
            "text-xs uppercase tracking-wide text-slate-500"
        )
        ui.label(describe_summary(report)).classes("text-sm font-medium text-slate-700")
        if not report.issues:
            ui.label("Todo en orden. No se detectaron avisos documentales.").classes(
                "w-full text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 "
                "rounded-lg p-4 text-center"
            )
        for issue in report.issues:
            classes = (
                "w-full justify-start text-left whitespace-normal rounded-lg border "
                "px-3 py-2 text-xs font-medium "
            )
            if issue.severity == "error":
                classes += "border-red-200 bg-red-50 text-red-900"
            else:
                classes += "border-amber-200 bg-amber-50 text-amber-900"
            issue_btn = (
                ui.button(
                    _issue_text(issue, org_tree),
                    on_click=_issue_handler(issue, service, on_refresh, dlg, notify_fn),
                )
                .props("flat no-caps align=left")
                .classes(classes)
            )
            issue_btn.props(f'data-code={issue.code}')
        with ui.row().classes("w-full justify-end gap-2 mt-2"):
            ui.button("Cerrar", color="blue-grey-7", on_click=dlg.close).props("outline")
    dlg.open()
    return report
