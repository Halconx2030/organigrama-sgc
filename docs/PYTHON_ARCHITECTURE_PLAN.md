# Propuesta de Evolución en Python Moderno (Corte: 27-11-2026)

> **Estado:** Propuesta alternativa lista para ejecutar.  
> **Versión visual interactiva (offline):** [plan_evolucion_python.html](plan_evolucion_python.html)  
> **Aplicación actual:** [../editor_de_organigrama_sgc.html](../editor_de_organigrama_sgc.html)
>
> **Nota de implementación (2026-12):** la aplicación entregada en `apps/python-sgc` materializa el PDF A4 vectorial con **ReportLab** y el PNG con **Pillow**, no con WeasyPrint/resvg. El PDF registra una fuente Unicode del sistema cuando está disponible (Arial/DejaVu) y usa Helvetica como reserva. Este documento conserva la propuesta original como referencia de diseño; el estado real y los límites vigentes están en [README.md](../README.md) y [MASTER_PLAN.md](../MASTER_PLAN.md).

---

## 1. Resumen Ejecutivo (Español / English)

### Español
El **Editor de Organigrama SGC** actual opera como un prototipo monolítico HTML/JS de **1.884 líneas** (~94,5 KB) y **55 funciones**. Mientras que la propuesta de Fase 2 (Vite + TypeScript) resuelve la modularidad en el navegador, sigue sujeta a limitaciones propias del cliente web: exportación PDF dependiente del diálogo de impresión de cada navegador, almacenamiento volátil en `localStorage` y ausencia de integración nativa con Excel o bases de datos corporativas.

Esta propuesta alternativa plantea reescribir y evolucionar el sistema en **Python 3.14 / 3.15** bajo **Arquitectura Limpia / Hexagonal**, utilizando librerías actualizadas al **27 de noviembre de 2026**: **uv 0.13.10**, **Pydantic 2.14.4**, **NiceGUI 4.1.0** sobre **FastAPI 0.165.0**, **SQLAlchemy 2.1.9 + Alembic 1.20.1**, **WeasyPrint 70.0** (PDF A4 Landscape vectorial determinista), **resvg-py 0.5.0** (PNG de alta resolución en Rust) y **openpyxl 3.1.5** (importación/exportación Excel SGC). El sistema incorpora **gestión Multi-Empresa** nativa y puede desplegarse tanto como aplicación web intranet (Docker OCI no-root) como **binario autoejecutable portable** (`Nuitka 4.3.4` + `pywebview 6.2.1`) sin instalar Python.

### English
The current **SGC Org Chart Editor** runs as a monolithic HTML/JS prototype of **1,884 lines** (~94.5 KB) and **55 functions**. While the Phase 2 (Vite + TypeScript) plan solves frontend modularity, it remains constrained by browser boundaries: print-dialog-dependent PDF output, volatile `localStorage`, and lack of native Excel or corporate database integration.

This alternative proposal designs a **Python 3.14 / 3.15** **Clean / Hexagonal Architecture** powered by the ecosystem verified as of **November 27, 2026**: **uv 0.13.10**, **Pydantic 2.14.4**, **NiceGUI 4.1.0** on **FastAPI 0.165.0**, **SQLAlchemy 2.1.9 + Alembic 1.20.1**, **WeasyPrint 70.0** (deterministic vector A4 Landscape PDF), **resvg-py 0.5.0** (Rust-based high-DPI PNG), and **openpyxl 3.1.5** (QMS Excel round-trips). It includes native **Multi-Company** isolation and supports both corporate intranet deployment (non-root OCI Docker) and a **zero-install portable self-executable** (`Nuitka 4.3.4` + `pywebview 6.2.1`).

---

## 2. Stack Tecnológico y Librerías Verificadas (27-11-2026)

| Categoría | Paquete / Herramienta | Versión | Rol en el Sistema |
| :--- | :--- | :--- | :--- |
| **Runtime** | **Python** | `3.15.2` / `3.14.10` | PEP 810 Lazy Imports, PEP 686 UTF-8 por defecto, `frozendict`, PEP 750 t-strings y PEP 649 anotaciones diferidas. |
| **Gestor** | **uv (Astral)** | `0.13.10` | Gestión ultrarrápida de entornos virtuales, dependencias y `uv.lock`. |
| **Contratos** | **Pydantic** | `2.14.4` | Modelos de dominio inmutables (`frozen=True`) y validación estricta en fronteras. |
| **Configuración** | **pydantic-settings** | `2.16.3` | Lectura tipada de `.env` con paridad estricta frente a `.env.example`. |
| **UI Híbrida** | **NiceGUI** | `4.1.0` | Interfaz reactiva en Python (Tailwind embebido offline) con modo Web y Desktop (`native=True`). |
| **API REST** | **FastAPI** | `0.165.0` | Endpoints tipados, contrato OpenAPI 3.1 congelable, OpenTelemetry y healthchecks. |
| **Servidor ASGI** | **Uvicorn** | `0.54.0` | Servidor ASGI de producción. |
| **Desktop** | **pywebview** / **PySide6** | `6.2.1` / `6.12.0` | Ventana nativa para NiceGUI (`pywebview`) o alternativa Qt 6 pura (`PySide6`). |
| **PDF A4** | **WeasyPrint** | `70.0` | Renderizado HTML/CSS + SVG a PDF A4 Landscape vectorial determinista (alt: `ReportLab 5.1.2`). |
| **PNG / Imágenes** | **resvg-py** / **Pillow** | `0.5.0` / `13.0.0` | Rasterización SVG -> PNG en Rust sin GTK en Windows; validación/procesamiento de logos. |
| **Plantillas / Excel** | **Jinja2** / **openpyxl** | `3.1.6` / `3.1.5` | Plantillas de impresión A4 y carga/descarga de matrices de cargos SGC en `.xlsx`. |
| **Persistencia** | **SQLAlchemy / SQLModel** | `2.1.9` / `0.0.50` | Persistencia relacional parametrizada (SQLite local / PostgreSQL intranet). |
| **Migraciones** | **Alembic** | `1.20.1` | Versionado reproducible de esquema de base de datos. |
| **Lint & Format** | **Ruff (Astral)** | `0.17.6` | Linter y formateador único con control de complejidad (`max-complexity = 12`). |
| **Type Checking** | **mypy** / **basedpyright** | `2.4.0` / `1.40.2` | Verificación estática estricta (emergentes en Rust: `ty 0.0.87`, `pyrefly 1.5.0`). |
| **Testing** | **pytest** + **cov** + **asyncio** | `9.2.0` / `7.1.0` / `1.5.0` | Pruebas unitarias e integración (`httpx 0.28.1`) con cobertura mínima `>= 85%`. |
| **Property / E2E** | **Hypothesis** / **Playwright** | `6.170.17` / `1.65.2` | Validación geométrica aleatoria (0 solapamientos) y pruebas E2E en navegador. |
| **Seguridad / Build** | **pip-audit** / **Nuitka** | `2.10.1` / `4.3.4` | Auditoría CVE en CI y compilación nativa opcional (`PyInstaller 6.22.3` como alternativa). |

---

## 3. Arquitectura Limpia / Hexagonal

```mermaid
flowchart TD
    UI["ui/ (NiceGUI 4.1 / pywebview)"] --> App["application/ (Casos de Uso, Undo/Redo)"]
    API["api/ (FastAPI 0.165)"] --> App
    UI --> Exp["exporters/ (WeasyPrint, resvg-py, openpyxl)"]
    API --> Exp
    App --> Domain["domain/ (Pydantic 2.14, Reglas Árbol)"]
    App --> Infra["infrastructure/ (SQLAlchemy 2.1, JSON I/O)"]
    Exp --> Layout["layout/ (Métricas SVG, Text-Fit)"]
    Exp --> Domain
    Infra --> Domain
    Layout --> Domain
```

---

## 4. Mapeo de Migración de las 55 Funciones Actuales

| Capa Python | Módulo Destino | Funciones Actuales a Migrar |
| :--- | :--- | :--- |
| **Domain** | `domain/validators.py` | `cloneDeep`, `normalizeMeta`, `normalizeTree`, `sanitizeNode` |
| **Domain** | `domain/tree_ops.py` | `findNodeAndParent`, `isDescendant`, `moveSelectedNodeSibling`, `reparentNode`, `addChildNode` |
| **Layout** | `layout/metrics.py` | `computeSubtreeMetrics`, `assignCoordinates`, `scanBounds` |
| **Layout** | `layout/text_fit.py` | `wrapTextLines`, `computeAdaptiveFontSize` |
| **Layout** | `layout/svg_builder.py` | `escapeHtml`, `createNodeBoxSVG`, `drawNodeRecursive`, `renderOrgChart`, `buildStandaloneSvgString` |
| **Application** | `application/history.py` | `pushUndoSnapshot`, `applySnapshot`, `undo`, `redo`, `updateHistoryButtons` |
| **Infrastructure** | `infrastructure/sqlite_repo.py` & `json_io.py` | `saveStateToStorage`, `loadStateFromStorage`, `exportToJSON`, `importFromJSON` |
| **Exporters** | `exporters/*.py` | `triggerBlobDownload`, `getSafeVersionTag`, `exportToSVG`, `exportToPNG`, `exportToPDF` |
| **UI** | `ui/*.py` | `populateParentSelect`, `collectEligible`, `updateReorderControls`, `selectNode`, `requestDeleteSelectedNode`, `requestResetDefaultData`, `setupSvgInteractions`, `finishDrag`, `renderMetaInfo`, `updateModalLogoPreview`, `renderModalVersions`, `openMetaModal`, `closeModal`, `addVersionRow`, `saveMetaModal`, `handleLogoFileChange`, `showConfirmModal`, `changeZoom`, `fitZoom`, `applyZoom`, `showToast`, `bindEvents` |

---

## 5. Soporte Multi-Empresa y Ejecutable Autoejecutable

- **Modelo Multi-Empresa (SQLAlchemy 2.1 + Alembic 1.20):**
  - Tabla `companies`: `id`, `slug`, `name`, `tax_id`, `logo_text`, `logo_image_path`, `theme_primary`, `theme_highlight`, `theme_soft`, `is_active`.
  - Tabla `org_charts` y `chart_revisions` con clave foránea indexada `company_id` y aislamiento obligatorio en todas las consultas parametrizadas.
  - Selector rápido de empresa en UI (`ui/company_switcher.py`), rutas REST `/api/v1/companies/{company_id}/charts`, exportación PDF A4 con branding propio y libro Excel multi-pestaña (`openpyxl 3.1.5`).
- **Modos Autoejecutables (Cero Instalación de Python):**
  1. **Binario Portable (`Nuitka 4.3.4` + `NiceGUI 4.1` `native=True` + `pywebview 6.2.1`):** `OrganigramaSGC.exe` sin consola negra ni Python previo, usando `./data/sgc_orgcharts.db` junto al ejecutable.
  2. **Alternativa Rápida CI (`PyInstaller 6.22.3`):** Empaquetado `--onedir`/`--onefile` con DLLs GTK/Pango para `WeasyPrint 70.0` (o fallback puro Python a `ReportLab 5.1.2`).
  3. **Intranet Corporativa:** Contenedor Docker OCI multi-stage con usuario no-root.

---

## 6. Hoja de Ruta en 8 Hitos

1. **Hito 1 — Scaffolding Python (`uv 0.13.10`, `Python 3.14/3.15`, `Ruff`, `mypy`):** Configurar `pyproject.toml`, `.env.example` y Quality Gate inicial.
2. **Hito 2 — Dominio Puro (`Pydantic 2.14.4`):** Modelos inmutables (`OrgNode`, `DocumentMeta`), prevención de ciclos y regla de nodos `staff` sin hijos.
3. **Hito 3 — Motor Geométrico SVG Puro + `Hypothesis 6.170.17`:** Métricas asimétricas, `wrap_text_lines` y verificación matemática de 0 solapamientos AABB.
4. **Hito 4 — Aplicación y Persistencia (`SQLAlchemy 2.1.9` + `Alembic 1.20.1`):** Historial Undo/Redo de 40 pasos, repositorio SQL parametrizado e import/export JSON v1 y Excel.
5. **Hito 5 — Exportadores A4 (`WeasyPrint 70.0`, `resvg-py 0.5.0`, `openpyxl 3.1.5`):** PDF A4 Landscape vectorial, PNG 300 DPI y planilla Excel SGC.
6. **Hito 6 — UI Híbrida (`NiceGUI 4.1.0` + `FastAPI 0.165.0` + `pywebview 6.2.1`):** Inspector lateral, modal SGC, drag-and-drop SVG, zoom y endpoints REST.
7. **Hito 7 — QA E2E (`Playwright 1.65.2`), Seguridad (`pip-audit 2.10.1`) y Contenedor OCI:** CI/CD GitHub Actions y contenedor OCI no-root con healthchecks HTTP 200.
8. **Hito 8 — Soporte Multi-Empresa (`company_id`) y Binario Autoejecutable (`Nuitka 4.3.4` + `pywebview 6.2.1`):** Aislamiento multi-empresa completo, branding por empresa y ejecutable portable `OrganigramaSGC.exe` sin instalar Python.

---

## 7. Definition of Done (DoD)
- [ ] Cobertura global de pruebas `>= 85%` (`pytest --cov-fail-under=85`) y `>= 95%` en `domain/` y `layout/`.
- [ ] `ruff check` (complejidad `<= 12`) y `mypy --strict` con `0` errores.
- [ ] `pip-audit` con `0` vulnerabilidades conocidas y duplicación `< 3%`.
- [ ] Exportación PDF A4 Landscape (WeasyPrint), PNG 300 DPI (resvg-py), SVG, JSON y Excel verificadas.
- [ ] Imagen Docker multi-stage con usuario no-root, healthchecks `/health/live`, `/health/ready` HTTP 200, aislamiento Multi-Empresa y binario autoejecutable validados.
