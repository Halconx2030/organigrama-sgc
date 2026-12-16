# Plan detallado de corrección — 17 hallazgos

**Proyecto:** Editor de Organigrama SGC  
**Fecha:** 2026-12-11  
**Alcance:** apps/web-ts, apps/python-sgc, shared/schemas, documentación y gates de calidad.  
**Objetivo:** corregir los 17 hallazgos del informe `REPORTE_REVISION_PROYECTO.html`, manteniendo la aplicación 100 % offline, el contrato `schemaVersion: 2` y la paridad funcional entre Web-TS y Python.

---

## 1. Principios de implementación

1. **No romper el contrato público** sin regenerar y versionar `openapi.json` / `openapi-freeze.json`.
2. **Corregir la causa, no el síntoma:** por ejemplo, un GET no debe “arreglarse” con un flag, sino dejando de mutar el contexto activo.
3. **Cada corrección debe quedar cubierta por una prueba** o por una verificación automatizada reproducible.
4. **Compatibilidad offline:** no se añaden CDNs, servicios remotos ni fuentes descargadas en tiempo de ejecución.
5. **Migración segura:** los datos existentes de IndexedDB y SQLite deben seguir cargando.

---

## 2. Matriz de correcciones

| ID | Severidad | Corrección | Archivos principales | Verificación |
|---|---|---|---|---|
| F-01 | Alta | Separar lecturas de escrituras: GET/exportaciones usan consultas puras; solo POST/PUT/PATCH/DELETE cambian contexto y persisten. | `api/routes_charts.py`, `api/routes_exports.py`, `application/services.py` | Test: GET no altera empresa/organigrama activo ni incrementa escrituras. |
| F-02 | Alta | Servicio por solicitud/página + lock compartido para historial y persistencia; selección de UI por cliente. | `api/deps.py`, `api/app.py`, `ui/main.py`, `ui/pages.py`, `application/services.py` | Test concurrente y test de dos clientes con selección independiente. |
| F-03 | Alta | Guardado incremental por empresa/organigrama; revisiones append-only, sin borrar toda la base. | `infrastructure/repository.py`, `infrastructure/orm_models.py` | Test: dos guardados no eliminan revisiones ni recrean filas ajenas. |
| F-04 | Media | Autoguardado debounced y serializado; render coalescido con `requestAnimationFrame`; aviso de error de guardado. | `state/store.ts`, `main.ts` | Tests de debounce, orden de guardado y error. |
| F-05 | Media | Limpiar historial al reemplazar workspace/eliminar empresa; IDs con UUID y validación de unicidad. | `state/history.ts`, `state/store.ts`, `domain/company-ops.ts` | Tests de import, borrado de empresa y colisión de IDs. |
| F-06 | Media | Generar un PDF real descargable en Web (sin diálogo de impresión), con A4 horizontal y texto vectorial. | `exporters/pdf-exporter.ts`, `exporters/index.ts` | Test: descarga un `%PDF-` válido y no llama `window.print()`. |
| F-07 | Media | Si IndexedDB contiene datos inválidos, conservar copia cruda, avisar y ofrecer respaldo antes de caer al workspace base. | `persistence/indexeddb-storage.ts`, `main.ts` | Tests de dato corrupto y de fallback. |
| F-08 | Media | Envolver todas las acciones NiceGUI en manejo de `DomainError`; no mostrar éxito si Undo/Redo no hizo nada. | `ui/pages.py` | Tests de `_run_refresh` y feedback. |
| F-09 | Media | Límites de tamaño, extensión, MIME y protección zip-bomb para JSON/Excel; middleware de cuerpo máximo. | `api/routes_exports.py`, `api/app.py`, `exporters/excel_exporter.py`, `ui/pages.py` | Tests 413/400 y archivo válido. |
| F-10 | Media | Incluir UI Python en cobertura, añadir pruebas de ramas Web y elevar el umbral de ramas. | `pyproject.toml`, tests, `vitest.config.ts` | `pytest --cov-fail-under=85`; `npm run test:coverage` con branches ≥ 85. |
| F-11 | Media | Pruebas de contrato compartido en ambos stacks contra `sgc-workspace.schema.json` y `golden-trees.json`. | `tests/contract`, `apps/web-ts/tests/contract` | Ambos suites validan el mismo JSON. |
| F-12 | Media | Actualizar README/MASTER_PLAN/ADR y añadir estado de implementación verificable. | `README.md`, `MASTER_PLAN.md`, `docs/` | Revisión de afirmaciones y comandos. |
| F-13 | Baja | Límite de dimensiones/píxeles del PNG y degradación controlada con mensaje. | `exporters/png-exporter.ts` | Test de vista enorme y de error. |
| F-14 | Baja | Foco atrapado/restaurado, `aria-modal`, cierre con Escape y arrastre por teclado en modales/SVG. | `ui/confirm-modal.ts`, `ui/meta-modal.ts`, `ui/drag-drop.ts`, `index.html` | Tests de foco y teclado. |
| F-15 | Baja | PDF Python sin cortes duros: ajuste con elipsis, fuente Unicode si existe en el sistema y fallback seguro. | `exporters/pdf_exporter.py` | Test de textos largos y caracteres acentuados. |
| F-16 | Baja | Impresión Web multipágina o escalado que evite recortes; estilos `@page` y guía de uso. | `styles/main.css`, `ui/a4-sheet-renderer.ts` | Test de clases de impresión y verificación manual. |
| F-17 | Baja | Cerrar motores/sesiones SQLite y eliminar `ResourceWarning` en pruebas. | `infrastructure/repository.py`, `api/app.py`, tests | `pytest -W error::ResourceWarning`. |

---

## 3. Fases de ejecución

### Fase 0 — Línea base y seguridad

- Ejecutar y guardar evidencia de: `npm run typecheck`, `npm run lint`, `npm run test:coverage`, `ruff check`, `mypy`, `pytest`.
- No modificar el reporte HTML.
- Crear este plan y una rama de trabajo local (si el repositorio lo permite).

### Fase 1 — Integridad del backend (F-01, F-02, F-03, F-17)

1. **Consultas puras**
   - Añadir a `OrgChartWorkspaceService`: `company(company_id)`, `chart(company_id, chart_id)`, `charts_for_company(company_id)` y `export_context(company_id, chart_id)`.
   - Los GET y exportaciones usan esas funciones sin `select_company`/`select_chart` y sin `save_workspace`.
   - Las mutaciones conservan la activación explícita, pero solo cuando el verbo HTTP es mutante.

2. **Aislamiento por solicitud**
   - Crear un `ServiceFactory`/`ServiceContext` con repositorio, `HistoryManager` y `RLock` compartidos.
   - `get_service` devuelve una instancia nueva cargada desde el repositorio; el lock protege escrituras y el historial.
   - En NiceGUI, cada `index_page` crea su propio servicio; la selección y el historial de UI no se comparten entre pestañas.
   - Mantener compatibilidad con `app.state.workspace_service` para pruebas/herramientas, pero no usarlo como estado mutable global de las rutas.

3. **Persistencia incremental**
   - `save_workspace` hace upsert de empresas/organigramas, elimina solo los ausentes y añade revisiones nuevas sin borrar las existentes.
   - `load_workspace` ordena empresas y organigramas de forma determinista.
   - Añadir `dispose()` al repositorio y cerrar el engine en el apagado de FastAPI/NiceGUI.

4. **Pruebas**
   - GET de listado/exportación no cambia `activeCompanyId/activeChartId`.
   - Guardar dos veces conserva revisiones y no recrea IDs.
   - Dos servicios con el mismo repositorio no comparten selección.
   - `pytest -W error::ResourceWarning` sin advertencias.

### Fase 2 — Seguridad y UI Python (F-08, F-09, F-15)

1. `_run_refresh` captura `DomainError` y errores inesperados, muestra `ui.notify` y no refresca si falla.
2. Undo/Redo comprueban el booleano y muestran “No hay cambios” cuando corresponde.
3. Validar uploads: extensión `.json/.xlsx`, tamaño máximo, límite de filas/zip y MIME; middleware `Content-Length` para cuerpos grandes.
4. PDF: función de recorte con elipsis basada en `pdfmetrics.stringWidth`, registro opcional de fuente Unicode del sistema, fallback Helvetica.
5. Pruebas de límites, errores de dominio y PDF con acentos/textos largos.

### Fase 3 — Frontend Web (F-04, F-05, F-06, F-07, F-13, F-14, F-16)

1. **Store**: guardado debounced (250 ms), cola serializada, `flush()` y callback de error; render con `requestAnimationFrame` en `main.ts`.
2. **Historial/IDs**: `clearAll()` y limpieza por empresa; `crypto.randomUUID()` con fallback; validación de unicidad en normalización.
3. **PDF**: exportador PDF nativo (A4 horizontal, cabecera SGC, árbol vectorial) y descarga; se elimina `window.print()` del flujo de exportación.
4. **IndexedDB**: detectar dato inválido, guardar copia `sgc_orgchart_corrupt_<timestamp>`, devolver warning y no descartar silenciosamente.
5. **PNG**: límite de lado/píxeles, mensaje de error y liberación de recursos.
6. **Accesibilidad**: utilidades de foco para modales, `aria-modal`, `aria-labelledby`, restauración de foco; arrastre por teclado (Ctrl+flechas o menú de destino) y alternativa accesible.
7. **Impresión**: hoja A4 con `@page`, evitar recortes; si el árbol excede, escalar o permitir varias páginas con aviso.
8. Pruebas nuevas para cada rama.

### Fase 4 — Calidad, contrato y documentación (F-10, F-11, F-12)

1. Añadir `jsonschema` a dev y validar el workspace exportado contra `shared/schemas/sgc-workspace.schema.json`.
2. En Web, añadir `ajv` como devDependency y validar el mismo esquema con JSON Schema 2020-12.
3. Incluir `ui/pages.py` en cobertura y añadir pruebas de helpers puros; si alguna rama de NiceGUI no es testeable, justificarla explícitamente, no ocultarla.
4. Subir umbral de ramas Web a 85 y añadir pruebas de `drag-drop`, `indexeddb-storage`, `png-exporter`, modales y zoom.
5. Actualizar README/MASTER_PLAN/ADR: PDF Web real, PDF Python ReportLab, cobertura real, límites de importación y comandos exactos.
6. Regenerar `openapi.json` y `openapi-freeze.json` si cambia el contrato HTTP.

---

## 4. Criterios de aceptación globales

- [x] Los 17 hallazgos tienen cambio de código o documentación verificable.
- [x] `npm run typecheck` y `npm run lint` pasan.
- [x] `npm run test:coverage` pasa con líneas/funciones/statements ≥ 85 y branches ≥ 85.
- [x] `ruff check`, `mypy --strict` y `pytest --cov-fail-under=85` pasan.
- [x] `pytest -W error::ResourceWarning` pasa.
- [x] El hash de `openapi.json` coincide con `openapi-freeze.json`.
- [x] Los tests de contrato validan el mismo workspace en TypeScript y Python.
- [x] No hay `window.print()` en la exportación PDF Web.
- [x] Los GET de la API no escriben en la base.
- [x] La aplicación sigue funcionando sin red y sin CDNs.

---

## 5. Orden de commits sugerido

1. `test: add regression coverage for review findings`
2. `fix(api): make reads pure and isolate workspace services`
3. `fix(repository): incremental save and append-only revisions`
4. `fix(security): validate uploads and PDF text`
5. `fix(web): debounce autosave, reset history and harden storage`
6. `feat(web): generate real PDF and limit PNG`
7. `feat(a11y): modal focus and keyboard drag`
8. `test(contract): validate shared schema in both stacks`
9. `docs: align implementation status and claims`

---

## 6. Riesgos y mitigación

| Riesgo | Mitigación |
|---|---|
| Cambiar GET rompe clientes que dependían del efecto lateral | Los endpoints de mutación siguen seleccionando; documentar que GET es idempotente. |
| Guardado incremental deja filas huérfanas | Transacción única + pruebas de borrado de empresa/organigrama. |
| PDF Web no reproduce exactamente el SVG | Prueba de validez y revisión visual; mantener SVG como formato vectorial de referencia. |
| Cobertura de NiceGUI baja | Extraer lógica pura a helpers y probar esa lógica; no ocultar archivos. |
| Fuente Unicode no disponible | Registro opcional con fallback Helvetica y advertencia documentada. |
| Migración de datos existentes | Normalizadores conservan compatibilidad v1/v2 y pruebas de round-trip. |

---

---

## 7. Cierre de implementación (2026-12-11)

Estado: **17/17 hallazgos corregidos y verificados**.

| Hallazgo | Implementación verificada |
|---|---|
| F-01 | GET de empresas/organigramas/exportaciones usan consultas puras; ya no seleccionan ni persisten contexto. Test de regresión incluido. |
| F-02 | `WorkspaceServiceContext` crea servicio por petición y por cliente NiceGUI; `RLock` e historial compartidos. |
| F-03 | Repositorio con upsert incremental y revisiones append-only; pruebas verifican que no se borran ni duplican revisiones. |
| F-04 | Autoguardado con debounce de 250 ms, cola serializada, `flush()` en `beforeunload` y render coalescido con `requestAnimationFrame`. |
| F-05 | `clearAll()` de historial al reemplazar workspace y al eliminar empresa; IDs con `crypto.randomUUID()` y normalización de unicidad. |
| F-06 | Exportador PDF 1.4 local en Web (A4 horizontal, cabecera, firmas y árbol vectorial); sin `window.print()`. |
| F-07 | Payload inválido de IndexedDB se conserva en `sgc_orgchart_corrupt_<timestamp>` y se informa mediante advertencia. |
| F-08 | `_run_refresh` captura `DomainError`/excepciones, registra y notifica; acciones directas y undo/redo informan fallos. |
| F-09 | Límite de cuerpo HTTP 16 MB, Excel 10 MB, JSON UI 5 MB; extensión y paquete `.xlsx` validados contra zip-bomb. |
| F-10 | Web exige ≥85% en cuatro métricas; Python mide `ui/main.py` y `ui/pages.py` y mantiene 93%. |
| F-11 | Tests de contrato con Ajv (Vitest) y jsonschema (pytest) sobre el esquema y fixtures compartidos. |
| F-12 | README, MASTER_PLAN (ADR-01..05) y nota de arquitectura Python alineados con la implementación real. |
| F-13 | Límites `MAX_PNG_SIDE=8192` y `MAX_PNG_PIXELS=32M` antes de crear el canvas 2×. |
| F-14 | Diálogos con `role=dialog`, `aria-modal`, foco atrapado/restaurado y alternativa de teclado `Alt+↑/↓` al arrastre. |
| F-15 | PDF con fuente Unicode del sistema y reserva Helvetica; recorte con elipsis medido; pruebas de acentos y textos largos. |
| F-16 | Impresión Web con altura automática y sin recorte silencioso; el árbol se escala al área disponible. |
| F-17 | Repositorios y motores se cierran en tests, lifespan FastAPI y shutdown de NiceGUI; `-W error::ResourceWarning` limpio. |

### Verificación final ejecutada

- Web: `npm run typecheck`, `npm run lint`, `npm run test:coverage` (64 tests, 15 archivos; statements 93.45%, branches 87.53%, functions 97.29%, lines 93.45%), `npm run build`, `npm run build:singlefile`.
- Python: `ruff check src tests`, `mypy src` (42 archivos), `pytest -q -W error::ResourceWarning --cov-fail-under=85` (61 tests, 93.14%).
- OpenAPI: SHA-256 `cce6c674e8ba99e44ade8b92586f210ef3bcfd5ae1f8e1873da94ebfb68bfd19`, idéntico a `openapi-freeze.json`.
