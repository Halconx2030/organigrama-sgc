"""Datos por defecto idénticos al prototipo SGC original."""

from .models import CompanyTheme, DocumentMeta, OrgNode, VersionEntry

DEFAULT_COMPANY_ID = "company-default"
DEFAULT_CHART_ID = "chart-default"

DEFAULT_COMPANY_THEME = CompanyTheme(
    primaryColor="#bce3fa",
    highlightColor="#60a5fa",
    softColor="#d9e6fc",
)

DEFAULT_ORG_DATA = OrgNode(
    id="root",
    title="GERENTE GENERAL",
    style="primary",
    type="line",
    children=(
        OrgNode(
            id="sub-rrhh",
            title="SUBGERENTE RRHH",
            style="primary",
            type="line",
            children=(
                OrgNode(
                    id="jefe-procesos",
                    title="JEFE DE PROCESOS",
                    style="primary",
                    type="line",
                    children=(
                        OrgNode(
                            id="jefe-remu",
                            title="JEFE DE REMUNERACIONES",
                            style="primary",
                            type="staff",
                            children=(),
                        ),
                        OrgNode(
                            id="adm-cert",
                            title="ADMINISTRATIVO CERTIFICACIÓN",
                            style="soft",
                            type="line",
                            children=(),
                        ),
                        OrgNode(
                            id="analista-remu",
                            title="ANALISTA REMUNERACIONES",
                            style="primary",
                            type="line",
                            children=(),
                        ),
                        OrgNode(
                            id="analista-rrhh",
                            title="ANALISTA RRHH",
                            style="primary",
                            type="line",
                            children=(),
                        ),
                    ),
                ),
                OrgNode(
                    id="jefe-gestion",
                    title="JEFE DE GESTIÓN DE PERSONAS",
                    style="primary",
                    type="line",
                    children=(
                        OrgNode(
                            id="adm-rrhh",
                            title="ADMINISTRATIVO RRHH",
                            style="primary",
                            type="line",
                            children=(),
                        ),
                    ),
                ),
            ),
        ),
        OrgNode(
            id="jefe-prev",
            title="JEFE PREVENCIÓN DE RIESGOS",
            style="primary",
            type="line",
            children=(
                OrgNode(
                    id="exp-prev",
                    title="EXPERTO PREVENCIÓN DE RIESGOS",
                    style="primary",
                    type="line",
                    children=(),
                ),
                OrgNode(
                    id="asist-prev",
                    title="ASISTENTE PREVENCIÓN RIESGOS",
                    style="primary",
                    type="line",
                    children=(),
                ),
            ),
        ),
        OrgNode(
            id="sub-finanzas",
            title="SUB GERENTE FINANZAS",
            style="primary",
            type="line",
            children=(
                OrgNode(
                    id="jefe-contab",
                    title="JEFE DE CONTABILIDAD Y FINANZAS",
                    style="primary",
                    type="line",
                    children=(
                        OrgNode(
                            id="analista-fin",
                            title="ANALISTA FINANZAS",
                            style="primary",
                            type="staff",
                            children=(),
                        ),
                        OrgNode(
                            id="secretaria",
                            title="SECRETARIA",
                            style="soft",
                            type="line",
                            children=(),
                        ),
                    ),
                ),
            ),
        ),
        OrgNode(
            id="sub-operaciones",
            title="SUB GERENTE DE OPERACIONES",
            style="highlight",
            type="line",
            children=(
                OrgNode(
                    id="jefe-operaciones",
                    title="JEFE DE OPERACIONES",
                    style="primary",
                    type="line",
                    children=(
                        OrgNode(
                            id="asist-op",
                            title="ASISTENTE OPERACIONES",
                            style="primary",
                            type="staff",
                            children=(),
                        ),
                        OrgNode(
                            id="sup-zonal",
                            title="SUPERVISOR ZONAL ADMINISTRADOR DE CONTRATO / CLUSTER",
                            style="primary",
                            type="line",
                            children=(
                                OrgNode(
                                    id="enc-turno",
                                    title="ENCARGADO DE TURNO",
                                    style="soft",
                                    type="line",
                                    children=(
                                        OrgNode(
                                            id="aux-op",
                                            title="AUXILIARES / OPERARIOS",
                                            style="soft",
                                            type="line",
                                            children=(),
                                        ),
                                    ),
                                ),
                            ),
                        ),
                    ),
                ),
            ),
        ),
        OrgNode(
            id="jefa-cuentas",
            title="JEFA DE CUENTAS",
            style="primary",
            type="line",
            children=(
                OrgNode(
                    id="asist-com",
                    title="ASISTENTE COMERCIAL",
                    style="primary",
                    type="line",
                    children=(),
                ),
            ),
        ),
        OrgNode(
            id="jefe-asistencia",
            title="JEFE CONTROL Y GESTIÓN DE ASISTENCIA",
            style="primary",
            type="line",
            children=(
                OrgNode(
                    id="analista-asist",
                    title="ANALISTA DE ASISTENCIA",
                    style="primary",
                    type="staff",
                    children=(),
                ),
                OrgNode(
                    id="adm-asist",
                    title="ADM. CONTROL ASISTENCIA",
                    style="primary",
                    type="line",
                    children=(),
                ),
            ),
        ),
    ),
)

DEFAULT_META = DocumentMeta(
    logo="Mi Empresa",
    logoImage="",
    version="04",
    date="01-03-2026",
    preparedBy="Ana Navarrete",
    preparedRole="Gestión de Personas",
    reviewedBy="Catalina Esquivel",
    reviewedRole="Gte RRHH",
    approvedBy="Ariel Maturana",
    approvedRole="Gerente General",
    versions=(
        VersionEntry(ver="01", desc="Creación", resp="Ana Navarrete", date="01-03-2024"),
        VersionEntry(
            ver="02",
            desc="Creación Dpto. Control y Gestión de Asistencia / Cambio Encargado de Turno",
            resp="Ana Navarrete",
            date="03-03-2025",
        ),
        VersionEntry(
            ver="03", desc="Eliminación cargo KAM", resp="Ana Navarrete", date="01-03-2026"
        ),
        VersionEntry(
            ver="04",
            desc="Incorporación cargo Sub Gerente de Operaciones",
            resp="Ana Navarrete",
            date="Actualizado",
        ),
    ),
)
