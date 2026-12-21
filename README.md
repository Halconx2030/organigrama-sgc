# Editor de Organigrama SGC / SGC Org Chart Editor

> **Español** | [English](#english)

## Español

Editor visual interactivo de organigramas corporativos diseñado para documentos del **Sistema de Gestión de Calidad (SGC)** en formato **A4 horizontal (Landscape)**, disponible ahora en **dos implementaciones modulares paralelas** (ambas **100% offline** y con soporte **Multi-Empresa**) además del prototipo original de referencia ([editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html)).

### Estructura del Monorepo
- [editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html) — Prototipo monolítico original (referencia).
- [shared/schemas/](shared/schemas/) — Contrato compartido JSON Schema `schemaVersion: 2` ([sgc-workspace.schema.json](shared/schemas/sgc-workspace.schema.json)) y fixtures de paridad ([golden-trees.json](shared/schemas/golden-trees.json)).
- [apps/web-ts/](apps/web-ts/) — **Opción 1 (Web TypeScript):** Vite + TypeScript estricto + Tailwind CSS v4 + `@fontsource/inter` offline + `IndexedDB` + build `singlefile`.
- [apps/python-sgc/](apps/python-sgc/) — **Opción 2 (Python Moderno):** Arquitectura Limpia con FastAPI (OpenAPI 3.1 congelado), NiceGUI, SQLAlchemy + Alembic, ReportLab PDF A4 vectorial, Pillow PNG y Excel `.xlsx` (`openpyxl`).
- [docs/PLAN_MEJORA_CONTINUA.md](docs/PLAN_MEJORA_CONTINUA.md) — Plan de mejora continua (hito M7) e [CHANGELOG.md](CHANGELOG.md).

### Ejecutables de Doble Clic (`releases/`)

Ambas opciones se pueden compilar como aplicaciones de escritorio listas para abrir con **doble clic** (sin consola ni instalación previa):

- **Opción 1 (Web Offline):** [releases/OrganigramaSGC_Web.lnk](releases/OrganigramaSGC_Web.lnk) -> [releases/web-ts/OrganigramaSGC_Web.exe](releases/web-ts/OrganigramaSGC_Web.exe) (abre ventana dedicada sin barra de direcciones y guarda datos en `data/web_profile`).
- **Opción 2 (Python Escritorio):** [releases/OrganigramaSGC_Python.lnk](releases/OrganigramaSGC_Python.lnk) -> [releases/python-sgc/OrganigramaSGC_Python/OrganigramaSGC_Python.exe](releases/python-sgc/OrganigramaSGC_Python/OrganigramaSGC_Python.exe) (ventana nativa `NiceGUI + pywebview` con base SQLite portable en `data/sgc_orgcharts.db`).

Para recompilar ambos ejecutables:
```powershell
powershell -ExecutionPolicy Bypass -File apps/web-ts/scripts/build_executable.ps1
powershell -ExecutionPolicy Bypass -File apps/python-sgc/scripts/build_executable.ps1
```

### Ejecución Rápida (Desarrollo)

#### Opción 1: Web TypeScript (`apps/web-ts`)
```powershell
cd apps/web-ts
npm install
npm run dev              # Servidor local de desarrollo
npm run build:singlefile # Genera dist-singlefile/index.html 100% offline (doble clic)
npm run test:coverage    # Pruebas Vitest con cobertura (umbrales 90 % líneas/sentencias/funciones, 88 % ramas)
```

#### Opción 2: Python Moderno (`apps/python-sgc`)
```powershell
cd apps/python-sgc
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".[dev]"
.\.venv\Scripts\python.exe -m sgc_orgchart.ui.main --mode web
.\.venv\Scripts\pytest.exe                # Cobertura mínima 95 % statements
.\.venv\Scripts\python.exe scripts\freeze_openapi.py        # Regenera openapi.json + openapi-freeze.json
.\.venv\Scripts\python.exe scripts\check_openapi_freeze.py  # Verifica congelación OpenAPI 3.1
.\.venv\Scripts\pip.exe install -e ".[dev,e2e]"             # Extra E2E (Playwright)
.\.venv\Scripts\python.exe -m playwright install chromium   # Navegador portable para E2E
.\.venv\Scripts\python.exe scripts\run_real_e2e.py          # E2E real (artefactos en %TEMP%\sgc-e2e)
```

### Estado de Implementación y Límites Conocidos

Tras la revisión técnica de los 17 hallazgos (ver [REPORTE_REVISION_PROYECTO.html](REPORTE_REVISION_PROYECTO.html) y [docs/PLAN_CORRECCION_17_HALLAZGOS.md](docs/PLAN_CORRECCION_17_HALLAZGOS.md)):

- **PDF Web real:** la exportación genera un PDF A4 horizontal localmente (cabecera, firmas y árbol vectorial); ya no abre el diálogo de impresión del navegador.
- **API de solo lectura en GET:** listar/consultar empresas, organigramas y exportaciones no cambia la empresa/organigrama activo ni escribe en SQLite.
- **Concurrencia controlada:** la API crea un servicio por petición y NiceGUI uno por cliente, compartiendo historial y un candado de exclusión mutua.
- **Persistencia incremental:** el guardado actualiza empresas/organigramas y agrega solo revisiones nuevas, preservando el historial de cambios existente.
- **Límites de carga:** 16 MB por cuerpo HTTP, 10 MB por Excel y 5 MB por JSON en la UI; se valida extensión y estructura del paquete `.xlsx`.
- **Cobertura honesta:** Web exige umbrales de cobertura en líneas, ramas, funciones y sentencias (90/88/90/90); Python exige ≥95 % de sentencias y mide `ui/main.py`, `ui/pages.py` y los módulos `ui/views/*`.
- **E2E portable:** `scripts/run_real_e2e.py` usa por defecto `%TEMP%/sgc-e2e` (configurable con `SGC_E2E_ARTIFACTS`), detecta Edge/Chrome/Chromium y Playwright quedó como extra opcional `[e2e]`.
- **Contrato verificado:** los fixtures de `shared/schemas/` se validan con JSON Schema 2020-12 en Vitest (Ajv) y pytest (`jsonschema`).
- **Fase 4 completada:** benchmarks en `docs/RENDIMIENTO.md`, seguridad de API local (Origin/Referer/CORS + `SGC_API_TOKEN`), respaldos automáticos rotativos y modal «Respaldos automáticos». Estado verificado: Web 319 tests (50 archivos, 99.36 % líneas / 93.24 % ramas / 99.79 % funciones) y Python 182 tests (97.47 % statements); OpenAPI congelado `3191284c…c91d7`.
- **Revisión documental y rol de producto:** panel «Revisar» en ambos stacks con `validateChart` / `validate_chart` y fixture compartido `shared/schemas/validation-fixtures.json`; cada aviso salta al cargo o abre Datos SGC. Web TypeScript es la **UI canónica** (multipágina, Excel/CSV, menú contextual y revisión) y Python es **escritorio + API local** con OpenAPI congelado.

Límites vigentes: la exportación PDF es multipágina A4 («Página X de N»); PNG y SVG exportan un organigrama por archivo. El almacenamiento es local por máquina (IndexedDB en Web, SQLite en Python). La API local valida `Origin`/`Referer` y CORS solo para loopback, admite token opcional `SGC_API_TOKEN` en mutaciones y los respaldos automáticos rotan los últimos 5 (Web `auto_backups`, Python `data/backups`). El proyecto se distribuye bajo la licencia **Apache License 2.0** (ver [LICENSE](LICENSE) y [NOTICE](NOTICE)).



## English

Interactive visual organizational chart editor tailored for **Quality Management System (QMS / SGC)** documents in **A4 Landscape** format, now available as **two parallel modular implementations** (both **100% offline** with **Multi-Company** support) alongside the original reference prototype ([editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html)).

### Monorepo Structure
- [editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html) — Original monolithic prototype (reference).
- [shared/schemas/](shared/schemas/) — Shared `schemaVersion: 2` JSON Schema ([sgc-workspace.schema.json](shared/schemas/sgc-workspace.schema.json)) and parity fixtures ([golden-trees.json](shared/schemas/golden-trees.json)).
- [apps/web-ts/](apps/web-ts/) — **Option 1 (Web TypeScript):** Vite + strict TypeScript + Tailwind CSS v4 + offline `@fontsource/inter` + `IndexedDB` + `singlefile` build.
- [apps/python-sgc/](apps/python-sgc/) — **Option 2 (Modern Python):** Clean Architecture with FastAPI (frozen OpenAPI 3.1), NiceGUI, SQLAlchemy + Alembic, vector ReportLab A4 PDF, Pillow PNG, and `.xlsx` Excel (`openpyxl`).

### Quick Start

#### Option 1: Web TypeScript (`apps/web-ts`)
```powershell
cd apps/web-ts
npm install
npm run dev
npm run build:singlefile
npm run test:coverage
```

#### Option 2: Modern Python (`apps/python-sgc`)
```powershell
cd apps/python-sgc
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".[dev]"
.\.venv\Scripts\python.exe -m sgc_orgchart.ui.main --mode web
.\.venv\Scripts\pytest.exe                # Minimum coverage 95 % statements
.\.venv\Scripts\python.exe scripts\freeze_openapi.py        # Regenerate openapi.json + openapi-freeze.json
.\.venv\Scripts\python.exe scripts\check_openapi_freeze.py  # Verify OpenAPI 3.1 freeze
.\.venv\Scripts\pip.exe install -e ".[dev,e2e]"             # Optional E2E extra (Playwright)
.\.venv\Scripts\python.exe -m playwright install chromium   # Portable browser for E2E
.\.venv\Scripts\python.exe scripts\run_real_e2e.py          # Real E2E (artifacts in %TEMP%\sgc-e2e)
```

### Implementation Status and Known Limits

After the technical review of 17 findings (see [REPORTE_REVISION_PROYECTO.html](REPORTE_REVISION_PROYECTO.html) and [docs/PLAN_CORRECCION_17_HALLAZGOS.md](docs/PLAN_CORRECCION_17_HALLAZGOS.md)):

- **Real Web PDF:** export builds an A4 landscape PDF locally (header, signatures, vector tree) instead of opening the browser print dialog.
- **Read-only GET API:** listing/reading companies, charts and exports no longer changes the active company/chart or writes to SQLite.
- **Controlled concurrency:** the API creates one service per request and NiceGUI one per client, sharing history and a mutual-exclusion lock.
- **Incremental persistence:** saving upserts companies/charts and appends only new revisions, preserving the existing change history.
- **Upload limits:** 16 MB per HTTP body, 10 MB per Excel file and 5 MB per UI JSON file; `.xlsx` extension and package structure are validated.
- **Honest coverage:** Web enforces coverage thresholds across lines, branches, functions and statements (90/88/90/90); Python requires ≥95 % statements and measures `ui/main.py`, `ui/pages.py` and `ui/views/*`.
- **Portable E2E:** `scripts/run_real_e2e.py` defaults to `%TEMP%/sgc-e2e` (override with `SGC_E2E_ARTIFACTS`), detects Edge/Chrome/Chromium, and Playwright is an optional `[e2e]` extra.
- **Verified contract:** `shared/schemas/` fixtures are validated with JSON Schema 2020-12 in Vitest (Ajv) and pytest (`jsonschema`).
- **Phase 4 completed:** benchmarks in `docs/RENDIMIENTO.md`, local API hardening (Origin/Referer/CORS + `SGC_API_TOKEN`), rotating automatic backups and the "Automatic backups" modal. Verified state: Web 319 tests (50 files, 99.36% lines / 93.24% branches / 99.79% functions) and Python 182 tests (97.47% statements); frozen OpenAPI `3191284c…c91d7`.
- **Document review and product role:** "Review" panel in both stacks powered by `validateChart` / `validate_chart` and the shared `shared/schemas/validation-fixtures.json` fixture; every warning jumps to its node or opens SGC Data. Web TypeScript is the **canonical UI** (multi-page, Excel/CSV, context menu and review) and Python is **desktop + local API** with frozen OpenAPI.

Current limits: PDF export is multi-page A4 ("Page X of N"); PNG and SVG export one chart per file. Storage is local per machine (IndexedDB on Web, SQLite on Python). The local API validates `Origin`/`Referer` and CORS for loopback only, supports an optional `SGC_API_TOKEN` for mutations, and automatic backups rotate the latest 5 (Web `auto_backups`, Python `data/backups`). The project is distributed under the **Apache License 2.0** (see [LICENSE](LICENSE) and [NOTICE](NOTICE)).
