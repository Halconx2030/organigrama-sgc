# Plan detallado de mejora continua — Editor de Organigrama SGC

**Proyecto:** Editor de Organigrama SGC (Dual Stack: Web-TS + Python)  
**Fecha:** 2026-12-16  
**Base verificada:** commit `a9a0b5c` (corrección de los 17 hallazgos)  
**Alcance:** `apps/web-ts`, `apps/python-sgc`, `shared/schemas`, documentación, CI y empaquetado Windows.

**Objetivo:** llevar el proyecto de "correcto y verificado" a "producto maduro y mantenible", cerrando los huecos detectados en la revisión del 16-dic sin romper el funcionamiento 100 % offline, el contrato `schemaVersion: 2` ni la paridad funcional entre ambos stacks.

---

## 1. Línea base actual (medida el 16-dic-2026)

| Indicador | Web-TS | Python |
|---|---|---|
| Tests | 232 (40 archivos) | 150 |
| Cobertura líneas/statements | ~99 % | 97.06 % |
| Cobertura ramas | ~97 % | — (no aplica al gate) |
| Cobertura funciones | ~99 % | — |
| Umbral exigido | 90/88/90/90 (líneas/ramas/funciones/sentencias) | 95 % statements |
| Lint / Tipado | ESLint OK · `tsc --noEmit` OK | Ruff OK · mypy `--strict` OK (55 archivos) |
| Contrato | `shared/schemas` validado con Ajv 2020-12 | validado con `jsonschema` |
| OpenAPI | — | SHA-256 `ecd97952260085c2a45bd53d6d8d12bd1544aca3467c6729f69de450a29221e8` = `openapi-freeze.json` |
| Ejecutables | `releases/web-ts/` (16-dic 10:16) | `releases/python-sgc/` (16-dic 10:18) |

---

## 2. Principios de ejecución

1. **No romper el contrato público** sin regenerar y versionar `openapi.json` / `openapi-freeze.json`.
2. **Paridad funcional:** toda capacidad nueva de dominio/UI debe existir o justificarse en ambos stacks; los fixtures de `shared/schemas/` siguen siendo la fuente de verdad.
3. **100 % offline:** sin CDNs, fuentes remotas, servicios ni telemetría.
4. **Retrocompatibilidad:** los respaldos `schemaVersion: 1` y `2` existentes deben seguir importando (campos nuevos opcionales).
5. **Cada mejora entra con pruebas** y con los gates de calidad en verde antes de commit.
6. **Cambios incrementales:** un tema por commit/PR, rebuildeando ejecutables al cerrar cada fase.

---

## 3. Matriz resumen de mejoras

| ID | Mejora | Prioridad | Esfuerzo | Fase | Estado |
|---|---|---|---|---|---|
| H-01 | `.gitattributes` para normalizar LF/CRLF | Alta | XS | 0 | Hecho (`ea6bc72`) |
| H-02 | `LICENSE`, `CHANGELOG.md` y tags de versión | Alta | XS | 0 | Hecho: `CHANGELOG.md` (`5ae3d6e`), licencia **Apache License 2.0** (`LICENSE`, `NOTICE`), metadatos `license` en `package.json`/`pyproject.toml` y tags anotados `v1.0.0`/`v2.0.0` |
| H-03 | Actualizar `MILESTONES.json` y backlog Fase 2.1 en `MASTER_PLAN.md` | Alta | XS | 0 | Hecho (`5ae3d6e`) |
| H-04 | CI: `-W error::ResourceWarning`, caché pip, verificación de freeze OpenAPI y job de empaquetado | Alta | S | 0 | Hecho (`3e4d94a`, `e07000d`) |
| H-05 | Dividir `apps/python-sgc/src/sgc_orgchart/ui/pages.py` (715 líneas) en módulos | Media | M | 0 | Hecho (`f8c5aae`; fachada de 126 líneas por restricción de módulos NiceGUI) |
| Q-01 | Cerrar huecos de cobertura Web (por archivo) | Alta | M | 1 | Hecho (`3d0ce5c`; 99.12 % líneas / 97.20 % ramas; umbrales 90/88/90/90) |
| Q-02 | Cerrar huecos de cobertura Python (`routes_charts`, `routes_exports`, etc.) | Alta | M | 1 | Hecho (`e07000d`; 95.63 % statements; umbral 95 %) |
| Q-03 | Test automático de congelación OpenAPI (hash vs `openapi-freeze.json`) | Alta | S | 1 | Hecho (`e07000d`) |
| Q-04 | Test E2E real parametrizado y portable (Playwright) integrable en CI | Media | M | 1 | Hecho (`e07000d`; `ALL_E2E_PASSED` local; paso CI opcional en `workflow_dispatch`) |
| P-01 | Exportación multipágina A4 con "Página X de N" | Alta | L | 2 | Hecho: `layout/pagination.{ts,py}` con paridad, PDF multipágina ambos stacks, indicador de páginas, fixture `largeTree41` y CSS de salto de página |
| P-02 | Buscador de cargos (Ctrl+F, sin acentos) y navegación por teclado en el SVG | Alta | M | 2 | Hecho: `ui/search-box.ts` / `ui/search.py`, ruta jerárquica, Ctrl+F y flechas/Enter en SVG; E2E actualizado a menús |
| U-01 | Reorganizar la barra superior en menús desplegables | Media | S | 2 | Hecho: menús accesibles Archivo/Exportar/Ver en ambos stacks manteniendo IDs y textos existentes |
| U-02 | Estados vacíos/onboarding e indicador "Guardado ✓" | Media | S | 2 | Hecho: `ui/onboarding.ts` / `ui/onboarding.py`, `ui/save-status.ts`, estado de guardado en store/servicio, preferencias IndexedDB v2 |
| S-02 | Preview A4 multipágina Web, exportación/importación Excel/CSV y menú contextual con duplicar rama | Alta | L | 3 | Hecho: `a4-sheet-renderer.ts` multipágina, `exporters/{chart-table,xlsx-exporter,csv-exporter}.ts`, `ui/context-menu.ts`, `duplicateBranch` y eliminación por nodo |
| S-03 | Panel «Revisar» con validación documental compartida y definición del rol de cada stack | Alta | M | 3 | Hecho: `validateChart` / `validate_chart`, fixture `shared/schemas/validation-fixtures.json`, paneles Revisar en Web y Python; Web TS UI canónica y Python escritorio + API local |

> Estado verificado tras Sprint 3: Web 319 tests (50 archivos, 99.36 % líneas / 93.24 % ramas / 99.79 % funciones) y Python 182 tests (97.47 % statements); OpenAPI congelado `3191284c…c91d7`.
| U-03 | Auditoría de accesibilidad automatizada (axe-core) y correcciones | Media | S | 2 | Hecho: `tests/ui/a11y.test.ts` con axe-core (0 violaciones), aria-labels de diálogos/inputs/modales y avisos accesibles |
| P-03 | Titulares, dotación y vacantes por cargo (capa de dominio + UI + exportaciones) | Alta | L | 3 | Hecho |
| P-04 | Colapsar/expandir ramas con badge de descendientes ocultos | Media | M | 3 | Hecho: estado de vista no persistido (`collapsedNodeIds` / `frozenset`), layout/SVG con badge `+N` y descendientes ocultos, menú Ver (Colapsar rama / Expandir todo / Colapsar todo), doble clic y tecla C, exports siempre completos |
| P-05 | Comparador visual de versiones (diff estructural) | Media | L | 3 | Hecho: `diffTrees`/`diff_trees` con fixture compartido `diff-fixtures.json`, snapshots persistidos en `chart_revisions` (migración 0002) y endpoints GET de solo lectura `/revisions` y `/revisions/{revision_id}` (OpenAPI regenerado `ecd97952…`), IndexedDB versión 3 con almacén `revisions` y poda de 30 por organigrama, modal "Comparar versiones" con resumen coloreado y "Restaurar esta versión" con confirmación, 210 tests Web / 131 Python |
| P-06 | Plantillas de industria y duplicar organigrama/empresa | Media | M | 3 | Hecho: 4 plantillas compartidas en `shared/templates/` (Manufactura, Salud, Retail, Servicios), clonado profundo con IDs nuevos (`cloneTreeWithNewIds` / `clone_tree_with_new_ids`), crear organigrama desde plantilla en modal Nuevo organigrama, duplicar organigrama (`Copia de ...`) y empresa completa con IDs nuevos, botones Duplicar y feedback en ambos stacks; pruebas Web 232 (40 archivos) y Python 150 (97.06 % statements) |
| E-01 | Benchmarks de rendimiento (300–500 nodos) y optimizaciones | Baja | S | 4 | Hecho: benchmark Web 301 nodos (layout 0.6 ms, render 3.0 ms; presupuestos <100 ms/<300 ms) y benchmark Python lento (layout 2.7 ms, paginación 5.4 ms, PDF 152 ms / 79 páginas); resultados en `docs/RENDIMIENTO.md` |
| E-02 | Endurecimiento de la API local (validación de `Origin`, token local opcional, CORS explícito) | Baja | S | 4 | Hecho: middleware rechaza orígenes externos y `Referer` desconocidos con 403, CORS restringido a loopback local, token opcional `SGC_API_TOKEN` (`X-SGC-Token`) en mutaciones con 401, pruebas de seguridad API y documentación en README |
| E-03 | Respaldo automático rotativo antes de operaciones destructivas | Baja | S | 4 | Hecho: Web IndexedDB v4 `auto_backups` (máx. 5) antes de Restaurar Base/importar/reemplazar, Python `data/backups` con `BackupManager` (máx. 5) antes de reset/importar/reemplazar/restaurar, modal «Respaldos automáticos» con descarga y restauración confirmada en ambos stacks, pruebas de rotación y restauración |

Leyenda de esfuerzo: XS ≤ 1 h · S ≤ 4 h · M 1–2 días · L 3–5 días (estimación orientativa de un desarrollador asistido).

---

## 4. Fase 0 — Higiene del repositorio y CI

### H-01 · Normalizar finales de línea
- **Problema:** cada operación git en Windows avisa `LF will be replaced by CRLF`.
- **Archivos:** nuevo `.gitattributes`.
- **Pasos:**
  1. Crear `.gitattributes` con `* text=auto eol=lf`, `*.ps1 text eol=crlf`, `*.cmd text eol=crlf`, `*.bat text eol=crlf` y `*.png|*.xlsx|*.pdf binary`.
  2. Renormalizar con `git add --renormalize .` en un commit dedicado (solo cambios de fin de línea).
  3. Añadir en `README.md` la nota de clonado Windows.
- **Aceptación:** `git diff --check` limpio; los avisos de CRLF desaparecen en el siguiente cambio.
- **Riesgo:** diff masivo de una sola vez; hacerlo en commit aislado y antes de cualquier otra tarea.

### H-02 · Licencia, changelog y versionado
- **Archivos:** `LICENSE`, `CHANGELOG.md`, `README.md`, `apps/web-ts/package.json`, `apps/python-sgc/pyproject.toml`.
- **Pasos:**
  1. Definir licencia con el usuario (propietaria/privada o MIT) y crear `LICENSE`.
  2. Crear `CHANGELOG.md` estilo Keep a Changelog con las versiones `2.0.0` (17 hallazgos, 2026-12-11) y `Unreleased`.
  3. Versionar `1.0.0` (prototipo), `2.0.0` (apps modulares) con tags git anotados.
  4. Enlazar changelog en `README.md`.
- **Aceptación:** `git tag -n` muestra los tags; cada release futura actualiza `CHANGELOG.md` y `MASTER_PLAN.md`.

### H-03 · Actualizar hitos y backlog
- **Problema:** `MILESTONES.json` sigue con fecha 2026-11-27 y no recoge la ronda de correcciones ni este plan.
- **Archivos:** `MILESTONES.json`, `MASTER_PLAN.md`, `README.md`.
- **Pasos:**
  1. Añadir hito `M6: Corrección 17 hallazgos` con fecha 2026-12-11 y estado `completed`.
  2. Añadir hito `M7: Mejora continua` con las fases de este plan y estado `planned`.
  3. Mover a "En Alcance (Fase 3)" los puntos que este plan convierte en trabajo activo (titulares, colapsar ramas, diff, plantillas).
- **Aceptación:** `MILESTONES.json` válido como JSON y coherente con `docs/PLAN_MEJORA_CONTINUA.md`.

### H-04 · Reforzar CI (`.github/workflows/ci.yml`)

- **Cambios en job `python-sgc`:**
  1. `pytest --cov=sgc_orgchart --cov-fail-under=85 -W error::ResourceWarning`.
  2. Cache de pip (`cache: pip` + `cache-dependency-path: apps/python-sgc/pyproject.toml`).
  3. Paso de verificación de freeze OpenAPI (ver Q-03).
- **Cambios en job `web-ts`:**
  1. Añadir `--coverage.reporter=text-summary` en CI para resumen legible.
- **Nuevo job `package-windows` (o workflow manual `workflow_dispatch`):**
  1. Solo en `workflow_dispatch` y tags `v*`.
  2. Ejecuta `build_executable.ps1` de ambos stacks en `windows-latest`.
  3. Publica `releases/` como artefacto.
- **Aceptación:** workflow válido; los jobs existentes siguen pasando en < 10 min.

### H-05 · Dividir `ui/pages.py`
- **Problema:** 715 líneas con 16 funciones de UI mezcladas; cuesta mantener y testear.
- **Archivos:** nuevo paquete `apps/python-sgc/src/sgc_orgchart/ui/views/` o módulos hermanos:
  - `ui/views/shell.py` (`register_pages`, layout raíz)
  - `ui/views/header.py` (`_render_header_actions`, `_render_context_selectors`, `_request_delete_chart`)
  - `ui/views/inspector_panel.py` (`_render_inspector_content`, `_render_hierarchy_controls`, `_on_svg_node_click`)
  - `ui/views/dialogs.py` (`_open_confirm_dialog`, `_open_rename_chart_dialog`, `_open_company_dialog`, `_open_meta_dialog`)
  - `ui/views/uploads.py` (`_handle_upload`, `_add_version_draft`)
  - `ui/pages.py` queda como fachada que re-exporta los símbolos públicos usados por los tests actuales.
- **Pasos:**
  1. Mover sin cambiar comportamiento (solo imports/renombres privados).
  2. Mantener `_run_refresh` en un helper compartido (`ui/actions.py`).
  3. Ejecutar tests UI existentes sin modificarlos salvo imports.
- **Aceptación:** `pages.py` ≤ 80 líneas; cobertura se mantiene ≥ 93 %; ruff/mypy/pytest verdes.
- **Estado:** Hecho en `f8c5aae`. `pages.py` quedó en 126 líneas (no ≤ 80) porque `index_page` debe seguir definido en el módulo `sgc_orgchart.ui.pages` para que NiceGUI y los tests puedan parchear `sgc_orgchart.ui.pages.ui.notify`; el resto de la lógica vive en `ui/views/{actions,dialogs,header,inspector,uploads}.py`. Cobertura resultante 93.26 % y 61 tests verdes en ese commit.

---

## 5. Fase 1 — Calidad, pruebas y contrato

### Q-01 · Cerrar huecos de cobertura Web
- **Objetivo:** subir los archivos con menor cobertura y elevar los umbrales globales en `vitest.config.ts`.

| Archivo | Actual (líneas / ramas) | Objetivo mínimo |
|---|---|---|
| `src/persistence/indexeddb-storage.ts` | 77.27 / 72.72 | 90 / 85 |
| `src/ui/zoom-controls.ts` | 72.72 / 100 | 90 / 100 |
| `src/ui/meta-modal.ts` | 78.33 / 69.56 | 90 / 85 |
| `src/ui/drag-drop.ts` | 96.84 / 60 | ≥ 90 / 85 |
| `src/ui/dialog-a11y.ts` | 100 / 73.68 | 100 / 85 |
| `src/ui/inspector.ts` | 84.66 / 85.71 | 90 / 85 |
| `src/state/store.ts` | 96.81 / 88.37 | ≥ 95 / 90 |
| `src/ui/company-switcher.ts` | 91 / 81.81 | 92 / 85 |

- **Pasos:**
  1. Escribir pruebas para las ramas sin cubrir: errores de apertura/escritura IndexedDB, backup corrupto, eventos de teclado y focus trap, drag por teclado, estados deshabilitados de zoom, edición de versión en modal.
  2. Usar `vi.useFakeTimers()` para debounce/RAF sin esperas reales.
  3. Eliminar el stderr ruidoso `Not implemented: navigation` de `exporters.test.ts` (mockear `HTMLAnchorElement.prototype.click`).
  4. Subir umbrales de `vitest.config.ts` a `lines/statements/functions ≥ 90` y `branches ≥ 88` cuando la medición real los supere con margen (≥ 2 puntos).
- **Aceptación:** `npm run test:coverage` verde con los nuevos umbrales; sin stderr inesperado.

### Q-02 · Cerrar huecos de cobertura Python

| Archivo | Actual | Objetivo |
|---|---|---|
| `api/routes_charts.py` | 73 % | ≥ 90 % |
| `api/routes_exports.py` | 81 % | ≥ 90 % |
| `domain/company_ops.py` | 89 % | ≥ 92 % |
| `domain/validators.py` | 91 % | ≥ 95 % |
| `api/routes_health.py` | 88 % | ≥ 95 % |

- **Pasos:**
  1. Tests de 404/409/422 en cada endpoint de `routes_charts.py` (empresa inexistente, organigrama inexistente, renombre inválido, undo/redo vacío).
  2. Tests de exportación por formato (`svg`, `png`, `pdf`, `xlsx`) y formato inválido; import de workspace con JSON inválido y límites de tamaño.
  3. Tests de validadores: colores de tema, longitudes máximas, árbol malformado, ciclos.
  4. Opcional: `--cov-branch` en pytest para medir ramas también en Python y fijar umbral de ramas ≥ 85.
- **Aceptación:** cobertura global ≥ 95 % statements; `pytest -W error::ResourceWarning` verde.

### Q-03 · Test de congelación OpenAPI
- **Archivos:** nuevo `apps/python-sgc/tests/contract/test_openapi_freeze.py`, `scripts/freeze_openapi.py` (ya existe), `.github/workflows/ci.yml`.
- **Pasos:**
  1. Test que compute SHA-256 de `openapi.json` y lo compare con `openapi-freeze.json` (y que `openapi.json` sea JSON parseable con versión 3.1.0).
  2. Test que regenere el esquema en memoria desde la app FastAPI y falle si difiere de `openapi.json` (detecta deriva sin congelar).
  3. Documentar en `README.md` el comando de regeneración (`python scripts/freeze_openapi.py`).
- **Aceptación:** ambos tests pasan; alterar un endpoint sin actualizar el freeze rompe el test.

### Q-04 · E2E real portable
- **Problema:** `apps/python-sgc/scripts/run_real_e2e.py` usa `ARTIFACT_DIR` con ruta fija `C:\Users\victor\.gemini\...` y no corre en CI.
- **Pasos:**
  1. Cambiar `ARTIFACT_DIR` a `Path(os.environ.get("SGC_E2E_ARTIFACTS", tempfile.gettempdir())) / "sgc-e2e"`.
  2. Mover dependencia `playwright` a un extra opcional `[e2e]` en `pyproject.toml` y documentar `playwright install chromium`.
  3. Detectar navegador disponible (Edge en Windows, Chromium en Linux) con fallback.
  4. Opcional: job CI `e2e` solo en `workflow_dispatch` para no alargar cada PR.
  5. Añadir caso E2E de exportación multipágina cuando exista P-01.
- **Aceptación:** script corre localmente en una máquina limpia con variables por defecto; artefactos en carpeta temporal.

---

## 6. Fase 2 — UX y producto inmediato

### P-01 · Exportación multipágina A4 (Web + Python)
- **Problema:** un organigrama grande se escala hasta ser ilegible en una sola A4; la numeración siempre dice "1 de 1".
- **Diseño funcional:**
  1. Nueva función pura de paginación en el dominio de layout de cada stack: `paginateTree(tree, metrics, pageCapacity)` que divide el árbol en páginas A4 horizontales.
  2. Estrategia: partir por subárboles de primer nivel agrupados equilibradamente por altura/ancho; si un subárbol no cabe solo, subdividir por sus hijos; si un único nodo excede la página, escalarlo como hoy.
  3. Cada página lleva el encabezado SGC completo (empresa, versión, fecha, firmas) y "PÁGINA X DE N".
  4. En la última página, la tabla de control de cambios; en las demás, pie reducido con "Continúa en página X+1".
  5. Aviso en UI: "El organigrama ocupa N páginas A4".
- **Archivos Web-TS:**
  - `src/layout/pagination.ts` (nuevo, puro y testeable)
  - `src/exporters/pdf-exporter.ts` (soporte multipágina `/Type /Pages /Count N`)
  - `src/exporters/png-exporter.ts` (exportar toda la lámina o página seleccionada; documentar comportamiento)
  - `src/ui/a4-sheet-renderer.ts`, `src/styles/main.css` (`@media print` con `break-after: page`)
  - `index.html` (contador de páginas dinámico en previsualización)
  - `src/exporters/svg-exporter.ts` (decidir: mantiene el documento completo en una lámina, documentado)
- **Archivos Python:**
  - `src/sgc_orgchart/layout/pagination.py` (nuevo, con paridad geométrica)
  - `src/sgc_orgchart/exporters/pdf_exporter.py` (varias páginas ReportLab)
  - `src/sgc_orgchart/exporters/svg_exporter.py` / `png_exporter.py` (nota de alcance)
  - `src/sgc_orgchart/domain/models.py` (si se añade metadato de paginación al resultado, no al contrato persistido)
- **Pruebas:**
  1. `pagination.test.ts` / `test_pagination.py`: árbol pequeño → 1 página; árbol profundo/ancho → N páginas; ningún nodo se pierde ni se duplica (conjunto de IDs igual al original); mismas páginas en ambos stacks con `golden-trees.json` ampliado.
  2. Exportador Web: PDF con `N` páginas (`/Count N`), texto "Página X de N" presente; sin `window.print()`.
  3. Exportador Python: `PdfReader`/ReportLab verifica número de páginas y contenido de acentos.
  4. Test de impresión: CSS contiene reglas de salto de página.
- **Aceptación:** un organigrama de 40+ nodos genera ≥ 2 páginas legibles; golden fixtures nuevos en `shared/schemas/`; paridad Web/Python.
- **Riesgo:** complejidad del algoritmo de partición; mitigar con función pura, property tests (Hypothesis en Python, fast-check manual o fixtures) y límite inicial "partir por rama de primer nivel".

### P-02 · Buscador de cargos y navegación por teclado
- **Web-TS:**
  1. `src/ui/search-box.ts`: input en barra o panel con atajo `Ctrl+F`, búsqueda case/accent-insensitive (`normalize('NFD')`), lista de coincidencias con cargo y ruta (padre → hijo).
  2. Al elegir coincidencia: seleccionar nodo, centrar/scroll al nodo y enfocar el inspector.
  3. Navegación con flechas en el SVG cuando hay nodo seleccionado: `↑` padre, `↓` primer hijo, `←/→` hermanos; `Enter` enfoca inspector; documentar en ayuda/tooltips.
- **Python:**
  1. `ui/search.py` con `ui.input` + `ui.select`/lista filtrada usando la misma normalización.
  2. Centrado/selección del nodo en la vista A4.
- **Pruebas:** búsqueda con acentos ("Gestión" ↔ "gestion"), sin resultados, salto a nodo, atajos de teclado (Web con `KeyboardEvent`).
- **Aceptación:** ambos stacks muestran el mismo conjunto de coincidencias para el mismo árbol; no rompe atajos existentes (`Ctrl+Z/Y`, `Alt+↑/↓`).

### U-01 · Reorganizar barra superior
- **Problema:** más de 20 controles visibles simultáneamente; en pantallas ≤ 1366 px se desborda.
- **Pasos (Web-TS `index.html`):**
  1. Agrupar en menús: **Archivo** (Importar/Guardar JSON, Respaldo Multi, Restaurar Base), **Exportar** (SVG, PNG, PDF), **Ver** (Zoom, Ajustar, Buscar), y dejar visibles Empresa/Mapa + Undo/Redo + acción primaria Exportar PDF.
  2. Implementar desplegables accesibles (patrón menú: `aria-haspopup`, `aria-expanded`, Escape, flechas, cierre por clic fuera) reutilizando `dialog-a11y.ts`.
  3. Mantener todos los `id` existentes para no romper tests/E2E.
- **Python:** aplicar la misma jerarquía en `ui/views/header.py` con `ui.menu()`/`ui.expansion`.
- **Aceptación:** en 1280×720 no hay scroll horizontal ni botones cortados; tests de teclado de menús; E2E actualizados.

### U-02 · Estados vacíos, onboarding e indicador de guardado
- **Web-TS:**
  1. Indicador en cabecera: "Guardando…" → "Guardado ✓" / "Error al guardar" conectado al estado de `store.ts` (usar el callback de error existente).
  2. Estado vacío cuando un organigrama no tiene nodos o al crear empresa: tarjeta con pasos ("Crea el primer cargo", "Arrastra para reordenar").
  3. Tooltips/ayuda breve inicial descartable (persistida en IndexedDB).
- **Python:** equivalente con `ui.notify` y etiqueta de estado en cabecera.
- **Aceptación:** tests de estados del indicador; sin cambios en el formato de datos.

### U-03 · Auditoría axe-core y accesibilidad
- **Web-TS:**
  1. Añadir `axe-core` (devDependency) y test que ejecute `axe.run(document)` en `ui-flows.test.ts`/nuevo `a11y.test.ts` sobre la pantalla principal y cada modal abierto.
  2. Corregir violaciones (`color-contrast`, `label`, `aria-*`, orden de tabulación).
  3. Revisar foco inicial en modales (`dialog-a11y.ts`) y regiones vivas para `toast.ts` (`role="status"`).
- **Python:** revisión manual equivalente de etiquetas en NiceGUI y contraste de botones (ya existe auditoría en `run_real_e2e.py`).
- **Aceptación:** 0 violaciones `serious`/`critical` de axe en pantalla principal y modales; residuo documentado si alguna no es aplicable.

---

## 7. Fase 3 — Producto avanzado

### P-03 · Titulares, dotación y vacantes por cargo
- **Contrato (`shared/schemas/sgc-workspace.schema.json`):** añadir a `OrgNode` campos **opcionales** (retrocompatibles dentro de `schemaVersion: 2`):
  - `holder?: string` (máx. 120 caracteres) — titular del cargo.
  - `positions?: integer ≥ 0` — dotación autorizada.
  - `vacancies?: integer ≥ 0` — vacantes (validar `vacancies ≤ positions` cuando ambos existan).
- **Dominio y normalización (ambos stacks):**
  1. Actualizar tipos/validadores y normalizadores (`domain/types.ts`, `domain/validators.ts`, `domain/models.py`, `domain/validators.py`).
  2. Conservar campos en `cloneTree`/`updateNode`/`deleteNode`/migración v1→v2 (los nodos v1 simplemente quedan sin campos).
  3. Fixtures nuevos en `shared/schemas/golden-trees.json` con titulares y acentos.
- **UI:**
  1. Inspector agrega sección "Titular y dotación" (holder, positions, vacancies, validación en vivo).
  2. En la tarjeta SVG: segunda línea opcional con titular o "Vacante" y badge `2/3`; estilos diferenciados para vacante.
  3. Modo/leyenda opcional para mostrar dotación.
- **Exportaciones:**
  - PDF/PNG: renderizar titular/dotación sin romper el `text-fit` actual (elipsis).
  - Excel: nuevas columnas Titular, Dotación, Vacantes y fila de resumen (total dotación, vacantes).
  - JSON respeta el esquema actualizado.
- **API Python:**
  1. Regenerar `openapi.json` y `openapi-freeze.json` (Pydantic expone los nodos).
  2. Actualizar `requirements.txt` si cambia algo.
- **Pruebas:** validación (negativos, vacantes > dotación), round-trip JSON, migración v1, render de tarjeta con/sin titular, Excel con columnas nuevas, PDF con texto largo + acentos, contrato compartido en ambos stacks.
- **Aceptación:** workspace sin campos nuevos sigue validando y exportando igual; con campos nuevos se conserva en ambos stacks.
- **Riesgo:** cambio de contrato; mitigado con campos opcionales y fixtures de compatibilidad.

### P-04 · Colapsar/expandir ramas
- **Diseño:** estado de vista (**no persistido** en el contrato) `collapsedNodeIds: Set<string>` en el store Web y en el estado de página Python.
- **Layout (ambos stacks):**
  1. Extender el motor de layout con opción `collapsedIds` (por defecto vacía, por lo que `golden-trees.json` no cambia).
  2. Los hijos ocultos no participan del cálculo; el nodo muestra un badge con el número de descendientes directos/ocultos.
  3. Al colapsar, mantener la selección si el nodo sigue visible.
- **UI:**
  1. Botón/icono en la tarjeta o menú contextual (`←/→` sobre nodo con hijos o doble clic) y atajo de teclado documentado.
  2. "Expandir todo / Colapsar todo" en menú **Ver**.
- **Pruebas:** geometría con nodos colapsados en ambos stacks con fixtures compartidos; nodo colapsado conserva sus hijos al expandir; exportaciones siempre exportan el árbol completo (decisión explícita y testeada).
- **Aceptación:** colapsar no altera los datos ni el JSON exportado; layout sin colapsos sigue idéntico (golden trees intactos).

### P-05 · Comparador de versiones (diff estructural)
- **Diseño:** comparar dos instantáneas de un organigrama (versión actual vs. última revisión persistida / línea seleccionada del historial) usando una función pura:
  - `diffTrees(a, b)` → `{ added: Node[], removed: Node[], moved: {id, fromParent, toParent}[], updated: {id, fields}[] }`.
- **Almacenamiento:**
  - Python ya persiste `chart_revisions`; exponer lecturas puras (GET solo lectura) para listar revisiones y obtener una revisión concreta.
  - Web: guardar la última instantánea exportada o las revisiones existentes en IndexedDB (revisar `indexeddb-storage.ts`; si no hay tabla de revisiones, añadir store `revisions` con poda por límite, p. ej. 30 por organigrama).
- **API Python (si se expone):** `GET /api/v1/companies/{company_id}/charts/{chart_id}/revisions` y `GET .../revisions/{revision_id}` (solo lectura; regenerar OpenAPI/freeze).
- **UI:** modal "Comparar versiones" con selector de versión base y resumen visual: verde añadidos, rojo eliminados, ámbar modificados/movidos; opción "Restaurar esta versión" como acción explícita con confirmación.
- **Pruebas:** función diff pura (añadir, quitar, renombrar, mover, cambiar titular), round-trip con revisión persistida, no mutación del estado activo en GET.
- **Aceptación:** comparación consistente entre stacks con los mismos fixtures; ninguna lectura de revisión escribe en SQLite/IndexedDB.

### P-06 · Plantillas de industria y duplicar
- **Plantillas:** definir 4 plantillas base en JSON dentro de `shared/templates/` (Manufactura, Salud, Retail, Servicios) con árbol + `docMeta` razonables, validadas contra el esquema.
- **Funcionalidad:**
  1. Crear organigrama desde plantilla (selector en modal "Nuevo organigrama").
  2. "Duplicar organigrama" (copia profunda con nuevos IDs y nombre "Copia de …").
  3. "Duplicar empresa" (perfil + organigramas con nuevos IDs).
- **Python:** operaciones equivalentes en `domain/company_ops.py` + UI en diálogo de organigrama/empresa.
- **Pruebas:** IDs únicos, independencia de la copia (mutar original no afecta copia), plantillas válidas en ambos contratos, UI feedback.
- **Aceptación:** paridad Web/Python; las plantillas offline no añaden red.

---

## 8. Fase 4 — Plataforma y rendimiento

### E-01 · Benchmarks de rendimiento
- **Web-TS:** script `tests/bench/layout.bench.ts` o test de rendimiento con árbol generado de 300–500 nodos midiendo layout + render SVG; presupuesto: layout < 100 ms, render < 300 ms en hardware de desarrollo.
- **Python:** `tests/bench/test_layout_perf.py` (marcado `slow`, no bloquea CI normal) y medición de PDF con 300 nodos.
- **Pasos correctivos si falla:** memoizar subárboles, limitar `requestAnimationFrame` a cambios reales, evitar `structuredClone` completo en cada edición.
- **Aceptación:** informe de tiempos documentado en `docs/` y sin regresiones notorias.

### E-02 · Endurecimiento de la API local
- **Contexto:** la API escucha en `127.0.0.1:8080`, pero cualquier web local/remota con acceso a loopback podría invocar POST.
- **Pasos:**
  1. Middleware que valide `Origin`/`Referer` permitidos (origen local de NiceGUI y `null`/vacío para herramientas) y rechace `POST/PUT/PATCH/DELETE` de orígenes desconocidos con 403.
  2. Deshabilitar CORS por defecto (o permitir solo orígenes locales explícitos).
  3. Opcional: token de sesión local en variable de entorno `SGC_API_TOKEN` exigido en mutaciones.
  4. Tests de 403/200 y documentación en README.
- **Aceptación:** clientes locales legítimos siguen funcionando; orígenes externos rechazados; OpenAPI sin cambios (si es middleware) o freeze regenerado.

### E-03 · Respaldo automático rotativo
- **Web-TS:** antes de "Restaurar Base" y de importar un workspace/JSON, guardar copia automática en IndexedDB (`auto_backups`, últimas 5).
- **Python:** antes de import de workspace y resets, copia del `.db` o volcado JSON cifrado/no en `data/backups/` con rotación (5 archivos).
- **UI:** pantalla simple "Respaldos automáticos" para descargar/restaurar una copia.
- **Aceptación:** operación destructiva siempre deja respaldo restaurable; tests de rotación y restauración.

---


### Nota de implementación (Fase 4 completada)
- **E-01:** benchmarks documentados en `docs/RENDIMIENTO.md` (Web 301 nodos: layout 0.6 ms, render 3.0 ms; Python 301 nodos: layout 2.7 ms, paginación 5.4 ms, PDF 152 ms, 79 páginas).
- **E-02:** API Python valida `Origin`/`Referer` locales (403 fuera de loopback), CORS explícito local y token opcional `SGC_API_TOKEN` en mutaciones (401 si falta o no coincide).
- **E-03:** respaldos automáticos rotativos (últimos 5) antes de operaciones destructivas en Web (IndexedDB v4 `auto_backups`) y Python (`data/backups`), con modal «Respaldos automáticos» para descargar y restaurar.
- **Verificación final:** Web 232 tests (40 archivos, ~99 % líneas/ramas, umbral 90/88/90/90); Python 150 tests (97.06 % statements, `ruff`/`mypy --strict` OK, 59 archivos); OpenAPI sin cambios (`ecd97952…a29221e8`); ejecutables y E2E revalidados.

## 9. Criterios de aceptación globales (por fase)

- [x] `npm run typecheck` y `npm run lint` sin errores (Web).
- [x] `npm run test:coverage` verde; umbrales finales: líneas/statements/funciones ≥ 90 %, ramas ≥ 88 % (tras Fase 2).
- [x] `ruff check src tests`, `mypy src` y `pytest -W error::ResourceWarning --cov-fail-under=85` verdes; cobertura Python ≥ 95 % tras Fase 1.
- [x] Hash de `openapi.json` coincide con `openapi-freeze.json` y el test de freeze pasa.
- [x] Tests de contrato compartido validan `sgc-workspace.schema.json` y `golden-trees.json` en ambos stacks.
- [x] Cero URLs externas/CDNs en `dist-singlefile/index.html` y en ejecutables.
- [x] Paridad funcional verificada con los mismos fixtures en Web-TS y Python.
- [x] Ejecutables de `releases/` reconstruidos y fechados al cerrar cada fase que toque código.
- [x] Documentación actualizada (`README.md`, `MASTER_PLAN.md`, `MILESTONES.json`, `CHANGELOG.md`, este plan con estado).

### Comandos de verificación de cierre de fase

```powershell
# Web
cd apps/web-ts
npm run typecheck
npm run lint
npm run test:coverage
npm run build
npm run build:singlefile

# Python
cd apps/python-sgc
.\.venv\Scripts\ruff.exe check src tests
.\.venv\Scripts\mypy.exe src
.\.venv\Scripts\pytest.exe -q -W error::ResourceWarning --cov-fail-under=85

# Contrato OpenAPI
(Get-FileHash openapi.json -Algorithm SHA256).Hash.ToLower()  # comparar con openapi-freeze.json

# Empaquetado (desde la raíz)
powershell -ExecutionPolicy Bypass -File apps/web-ts/scripts/build_executable.ps1
powershell -ExecutionPolicy Bypass -File apps/python-sgc/scripts/build_executable.ps1
```

---

## 10. Riesgos y mitigación

| Riesgo | Mitigación |
|---|---|
| Paginación multipágina rompe la paridad de layout | Función pura espejo en ambos stacks + fixtures compartidos + property test "ningún nodo perdido/duplicado". |
| Campos nuevos rompen respaldos v1/v2 | Campos opcionales, normalizadores tolerantes, fixtures de compatibilidad, no subir `schemaVersion`. |
| `openapi.json` deriva sin congelar | Q-03 añade test de regeneración en CI; documentar comando de freeze. |
| Diff grande por `.gitattributes` | Commit aislado de solo renormalización. |
| Colapsar ramas afecta exportación | Decisión explícita: exportaciones siempre usan árbol completo; test que lo verifica. |
| E2E inestable en CI | Job opcional `workflow_dispatch`; detectar navegador disponible; tiempos de espera explícitos. |
| Refactor de `pages.py` rompe UI | Mover sin cambiar lógica, mantener fachada de re-exportación, correr tests UI existentes. |
| Licencia sin definir | Resuelto: el proyecto se distribuye bajo **Apache License 2.0** (`LICENSE` y `NOTICE` en la raíz). |

---

## 11. Orden sugerido de commits

1. `chore: normalize line endings with gitattributes`
2. `docs: add license, changelog and version tags` (tras definir licencia)
3. `docs: update milestones and master plan for continuous improvement`
4. `ci: enforce resource warnings, openapi freeze and packaging job`
5. `refactor(python): split ui pages into views modules`
6. `test(web): close coverage gaps and raise thresholds`
7. `test(python): close coverage gaps in api and domain`
8. `test(contract): add openapi freeze verification`
9. `test(e2e): make real e2e script portable`
10. `feat(layout): add a4 pagination with page numbering in both stacks`
11. `feat(web): add chart search and keyboard navigation`
12. `feat(ui): reorganize toolbar into accessible menus and save status`
13. `test(a11y): add axe-core audit`
14. `feat(domain): add holder and headcount fields to org nodes`
15. `feat(layout): support collapsing branches`
16. `feat: add structural version diff and revision restore`
17. `feat: add industry templates and duplicate company/chart`
18. `perf: add layout/export benchmarks and optimizations`
19. `security(api): restrict origins and harden local API`
20. `feat(persistence): add rotating automatic backups`

---

## 12. Seguimiento

Actualizar al cerrar cada tarea la columna Estado en la sección 3 (pendiente / en curso / hecho) y registrar en `CHANGELOG.md` bajo `Unreleased`.
