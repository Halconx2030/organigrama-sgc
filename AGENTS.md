# AGENTS.md — Editor de Organigrama SGC

Guía para agentes de IA que trabajen en este repositorio. Responde siempre en el idioma del usuario (normalmente español); la UI, la documentación y la mayoría de los commits están en español.

## Visión general

Monorepo con **dos implementaciones paralelas e interoperables** de un editor de organigramas para documentos SGC (A4 horizontal), con **100 % operación offline** y soporte multi-empresa:

- `apps/web-ts/` — **UI canónica**. Vite 7 + TypeScript estricto + Tailwind CSS v4 + `@fontsource/inter` + IndexedDB (`idb`) + build `singlefile`. Capas: `src/{domain,layout,state,persistence,exporters,ui}`. Tests en `tests/` (Vitest + jsdom + axe-core).
- `apps/python-sgc/` — **escritorio + API local**. Arquitectura limpia con FastAPI (OpenAPI 3.1 congelado), NiceGUI + pywebview, SQLAlchemy + Alembic, ReportLab (PDF), Pillow (PNG), openpyxl (Excel). Capas en `src/sgc_orgchart/{domain,layout,application,infrastructure,exporters,api,ui}`. `ui/pages.py` es una fachada delgada; los módulos viven en `ui/views/*` (restricción de módulos NiceGUI). Tests en `tests/` (pytest).
- `shared/` — contrato compartido: `schemas/sgc-workspace.schema.json` (`schemaVersion: 2`), fixtures de paridad (`golden-trees.json`, `diff-fixtures.json`, `validation-fixtures.json`) y plantillas de industria (`templates/*.json`).
- `editor_de_organigrama_sgc.html` — prototipo monolítico original de referencia; no es la base de código activa.
- `docs/` — planes y reportes (`PLAN_MEJORA_CONTINUA.md`, `PLAN_CORRECCION_17_HALLAZGOS.md`, `RENDIMIENTO.md`, etc.).
- `releases/`, `coverage/`, `data/*.db`, `build/`, `dist*`, `.venv/`, `node_modules/` son artefactos generados e ignorados por git; no editarlos a mano.

Documentos de referencia: `README.md`, `MASTER_PLAN.md`, `CHANGELOG.md`, `docs/PLAN_MEJORA_CONTINUA.md`.

## Invariantes no negociables

1. **100 % offline**: prohibido cualquier CDN, fuente remota, telemetría o llamada de red en runtime. El CI falla si `dist-singlefile/index.html` referencia `cdn.tailwindcss.com` o `fonts.googleapis.com`.
2. **Contrato compartido**: `schemaVersion: 2` con migración automática desde `v1`. Todo campo nuevo debe ser opcional/retrocompatible. Si cambia el esquema, actualiza fixtures y valida en ambos stacks (Ajv 2020-12 en Web, `jsonschema` en Python).
3. **Paridad de dominio/layout**: el motor SVG y la paginación TS y Python usan exactamente las mismas constantes y fórmulas, verificadas contra los fixtures compartidos. Toda capacidad nueva se implementa o se justifica en ambos stacks.
4. **API local sin efectos en lecturas**: los endpoints `GET` son de solo lectura (no cambian empresa/organigrama activo ni escriben en SQLite). Las mutaciones solo ocurren en `POST/PUT/PATCH/DELETE`; un servicio por petición/cliente con `RLock` e historial compartido; guardado incremental preservando `chart_revisions`.
5. **OpenAPI 3.1 congelado**: `apps/python-sgc/openapi.json` + `openapi-freeze.json` (SHA-256). Cualquier cambio de rutas/esquemas de la API exige regenerar (`freeze_openapi.py`) y verificar (`check_openapi_freeze.py`), y commitear ambos archivos.
6. **Seguridad de la API local**: validación de `Origin`/`Referer`, CORS solo loopback, token opcional `SGC_API_TOKEN` (`X-SGC-Token`) en mutaciones. Límites: 16 MB por cuerpo HTTP, 10 MB por Excel, 5 MB por JSON en UI; validar extensión y estructura del paquete `.xlsx` (protección zip-bomb).
7. **Persistencia local**: IndexedDB en Web (versión 4; incluye `auto_backups`, `revisions`, `preferences`); SQLite en Python (`data/sgc_orgcharts.db`, migraciones Alembic en `alembic/versions/`). Respaldos automáticos rotativos: últimos 5 (Web `auto_backups`, Python `data/backups`).
8. **Exportaciones**: PDF A4 horizontal multipágina con «Página X de N» (nunca `window.print()` en Web); PNG y SVG exportan un organigrama por archivo; XLSX/CSV con cabeceras y metadatos SGC. Las ramas colapsadas se exportan completas (el colapso es estado de vista no persistido). Posiciones manuales `{x, y}` y conectores Bézier deben respetarse en ambos stacks y en el fallback Pillow.
9. **Accesibilidad**: modales con `role="dialog"`, `aria-modal`, foco atrapado/restaurado; alternativa de teclado (`Alt+↑/↓`) al arrastre; `axe-core` debe reportar 0 violaciones.
10. **Calidad**: TypeScript `strict` + `noUncheckedIndexedAccess` + `no-explicit-any`; ESLint `complexity <= 12`; Ruff `C901 <= 12`, `line-length = 100`; `mypy --strict`; cobertura Web 90/88/90/90 (líneas/ramas/funciones/statements, excluye `src/main.ts`); cobertura Python ≥ 95 % statements (incluye `ui/main.py`, `ui/pages.py`, `ui/views/*`). **No bajar umbrales ni excluir código para pasar gates**: agrega pruebas.

## Comandos y gates

Las gates de CI (`.github/workflows/ci.yml`) deben pasar antes de dar por cerrado un cambio.

### Web TypeScript (`apps/web-ts`, Node 22 en CI)

```powershell
cd apps/web-ts
npm run typecheck          # tsc --noEmit
npm run lint               # ESLint
npm run test:coverage      # Vitest + v8, umbrales 90/88/90/90
npm run build
npm run build:singlefile   # dist-singlefile/index.html (offline, doble clic)
```

### Python (`apps/python-sgc`, Python >= 3.12; CI usa 3.14; venv local en `.venv`)

```powershell
cd apps/python-sgc
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\mypy.exe src
.\.venv\Scripts\python.exe scripts\check_openapi_freeze.py
.\.venv\Scripts\pytest.exe     # addopts: cobertura >= 95 %, -m 'not slow', asyncio auto
```

Si no existe el venv: `python -m venv .venv; .\.venv\Scripts\pip.exe install -e ".[dev]"`.

Regenerar el contrato congelado tras cambiar la API:

```powershell
.\.venv\Scripts\python.exe scripts\freeze_openapi.py
.\.venv\Scripts\python.exe scripts\check_openapi_freeze.py
```

Tests lentos de rendimiento (excluidos por defecto): `.\.venv\Scripts\pytest.exe -m slow`.

E2E real (requiere ejecutables recompilados en `releases/`):

```powershell
.\.venv\Scripts\pip.exe install -e ".[dev,e2e]"
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe scripts\run_real_e2e.py   # artefactos en %TEMP%\sgc-e2e (SGC_E2E_ARTIFACTS)
```

## Estrategia de ramas

- `main` es **producción**: solo recibe cambios ya validados (gates en verde y probados en `develop`). No se trabaja directamente sobre ella.
- `develop` es la rama de **integración**: aquí se acumulan las modificaciones y mejoras en curso. Todo desarrollo diario parte de `develop`.
- Para pasar cambios a producción, integra `develop` en `main` (preferiblemente fast-forward o merge commit) una vez validados y ejecuta los gates; después crea el tag de versión desde `main`.
- Si se requiere un arreglo urgente de producción, crea una rama `hotfix/...` desde `main`, valídala y fusiónala de vuelta tanto en `main` como en `develop`.

```powershell
git switch develop
git pull --ff-only origin develop
# ... trabajar y commitear ...
git push origin develop

# Cuando esté listo para producción:
git switch main
git pull --ff-only origin main
git merge --ff-only develop     # o merge commit si main tiene hotfixes
git push origin main
```

El CI se ejecuta en `push` y `pull_request` hacia `main` y `develop`.

## Flujo de trabajo contract-first

1. **Entiende el alcance**: ¿dominio, layout, estado/persistencia, exportadores, UI, API, contrato compartido o empaquetado?
2. **Contrato primero**: si el cambio toca datos o comportamiento observable, revisa/actualiza `shared/schemas/` y sus fixtures; recuerda retrocompatibilidad v1/v2.
3. **Paridad dual**: implementa el cambio en TS y Python (misma lógica pura y mismas constantes) y añade pruebas en `apps/web-ts/tests/<capa>/` y `apps/python-sgc/tests/<capa>/`.
4. **API**: si cambian rutas/esquemas, regenera y congela OpenAPI; nunca edites `openapi.json` a mano.
5. **Gates**: ejecuta todas las gates de ambos stacks afectados y verifica cobertura.
6. **Documentación**: agrega entrada en `CHANGELOG.md` (sección `[Unreleased]`) y actualiza `README.md`/`docs/` si cambian comportamiento, límites o comandos. Actualiza `MASTER_PLAN.md`/`MILESTONES.json`/`docs/PLAN_MEJORA_CONTINUA.md` si corresponde a un hito o tarea del plan.
7. **Commit**: Conventional Commits (histórico: `feat:`, `fix:`, `docs:`, `style:`, `chore(release):`), en español, un tema por commit, sobre la rama `develop` (nunca directamente en `main`).

## Convenciones del repositorio

- Finales de línea según `.gitattributes`: LF en el repo; CRLF solo en `*.ps1`, `*.cmd`, `*.bat`.
- Licencia Apache-2.0 (`LICENSE`, `NOTICE`); no introduzcas dependencias con licencias incompatibles ni código copiado sin atribución.
- Versión sincronizada en `apps/web-ts/package.json`, `apps/python-sgc/pyproject.toml`, `src/sgc_orgchart/__init__.py` (`__version__`), `api/app.py` (`version=...`) y OpenAPI regenerado; tags anotados `v*`.
- Scripts Windows de empaquetado: `apps/web-ts/scripts/build_executable.ps1` (singlefile + launcher C# `launcher/WebLauncher.cs`) y `apps/python-sgc/scripts/build_executable.ps1` (PyInstaller `--onedir`, copia `nicegui`, `alembic`, `shared/templates`, acceso directo `.lnk`).
- No cambies textos/IDs de menús y controles usados por el E2E (Archivo / Exportar / Ver, etc.) sin actualizar `scripts/run_real_e2e.py`.
- El proyecto no usa Supabase ni servicios en la nube; no añadas integrations de red.

## Skills del proyecto (`.opencode/skills/`)

- `sgc-dual-stack-parity` — checklist contract-first y ejecución de gates al modificar dominio/layout/UI/API/contrato.
- `sgc-release-executables` — bump de versión, changelog, tags, ejecutables Windows y E2E real.
- `sgc-exporters-a4` — convenciones de PDF/PNG/SVG/XLSX/CSV y paginación A4.
- `sgc-testing-ui` — patrones de Vitest/axe-core, pytest/NiceGUI, Hypothesis, contrato y E2E.
