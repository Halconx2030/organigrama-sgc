---
name: SGC Testing UI
description: Testing patterns for the SGC org chart monorepo. Use when writing or fixing tests in apps/web-ts (Vitest, jsdom, axe-core, contract tests, benchmarks) or apps/python-sgc (pytest, NiceGUI UI helpers, Hypothesis, contract tests, slow benchmarks), or when running/debugging the real Playwright E2E script.
---

# SGC Testing UI

Patrones y comandos para probar ambos stacks sin romper los umbrales de cobertura ni la paridad.

## Web TypeScript (`apps/web-ts`)

- Runner: Vitest (`environment: 'jsdom'`), incluye `tests/**/*.test.ts`, timeout 15 s. Cobertura v8 con reporters `text`, `html`, `lcov` en `coverage/`; umbrales **90 líneas / 88 ramas / 90 funciones / 90 statements**; excluye `src/main.ts`.
- Estructura espejo de `src/`: `tests/domain/`, `tests/layout/`, `tests/state/`, `tests/persistence/`, `tests/exporters/`, `tests/ui/`.
- Comandos:

```powershell
cd apps/web-ts
npm test -- tests/ui/context-menu.test.ts   # archivo puntual
npm run test:coverage                        # suite completa + umbrales
npm run typecheck
npm run lint
```

- **Accesibilidad**: `tests/ui/a11y.test.ts` usa `axe-core` (0 violaciones). Los modales deben tener `role="dialog"`, `aria-modal`, foco atrapado/restaurado (`src/ui/dialog-a11y.ts`); patrón de confirmación en `src/ui/confirm-modal.ts`; atajo de teclado `Alt+↑/↓` como alternativa al drag.
- **Contrato**: `tests/contract/shared-schema.test.ts` y `templates-schema.test.ts` validan `shared/` con Ajv 2020-12.
- **Benchmarks**: `tests/bench/layout-perf.test.ts` (presupuestos: layout < 100 ms y render < 300 ms para 301 nodos; resultados en `docs/RENDIMIENTO.md`).
- Mocks de IndexedDB/downloads: sigue los patrones existentes en `tests/persistence/` y `tests/exporters/`; no añadas dependencias de red.

## Python (`apps/python-sgc`)

- Runner: pytest con `addopts = --cov=sgc_orgchart --cov-report=term-missing --cov-fail-under=95 -m 'not slow'`, `asyncio_mode = auto`. Cobertura mide `src/sgc_orgchart` incluyendo `ui/main.py`, `ui/pages.py` y `ui/views/*`.
- Estructura: `tests/{api,application,bench,contract,domain,exporters,infrastructure,layout,ui}/`.
- Comandos:

```powershell
cd apps/python-sgc
.\.venv\Scripts\pytest.exe tests/domain/test_validation.py   # archivo puntual
.\.venv\Scripts\pytest.exe                                   # suite completa con gate 95 %
.\.venv\Scripts\pytest.exe -m slow                           # benchmarks (no en CI normal)
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\mypy.exe src
```

- **UI NiceGUI**: usa los helpers existentes (`tests/ui/ui_test_helpers.py`, `tests/ui/conftest.py`, `ui_test_helpers.py`) para simular páginas/eventos sin navegador; sigue el estilo de `test_pages_flows.py`/`test_pages_simulation.py`. Ten en cuenta que `ui/pages.py` es una fachada y la lógica vive en `ui/views/*`.
- **Propiedades**: Hypothesis en `tests/domain/` (p. ej. `test_tree_ops.py`); mantén ejemplos reproducibles y sin estado global.
- **Contrato**: `tests/contract/test_shared_schema.py`, `test_validation_fixture.py` y `test_openapi_freeze.py` (hash del OpenAPI congelado).
- **API**: `tests/api/test_api.py` y `test_api_security.py` (Origin/Referer, CORS loopback, `SGC_API_TOKEN`, límites de cuerpo); CI ejecuta pytest con `-W error::ResourceWarning` (cierra motores/repositorios y archivos temporales).
- **Empaquetado/E2E**: el job CI `package-windows` corre solo en `workflow_dispatch` o tags `v*`; ahí se instala `[dev,e2e]` y se ejecuta `scripts/run_real_e2e.py`.

## E2E real portable (`apps/python-sgc/scripts/run_real_e2e.py`)

- Requiere ejecutables compilados en `releases/` (recompila con las skills `sgc-release-executables` antes de correrlo).
- Instalación: `.\.venv\Scripts\pip.exe install -e ".[dev,e2e]"` y `.\.venv\Scripts\python.exe -m playwright install chromium`.
- Ejecución: `.\.venv\Scripts\python.exe scripts\run_real_e2e.py`.
- Variables: `SGC_E2E_ARTIFACTS` (default `%TEMP%\sgc-e2e`), `SGC_E2E_BROWSER` (canal Edge/Chrome/Chromium), `SGC_E2E_WEB_PORT` (18981), `SGC_E2E_PY_PORT` (18991).
- Navega por los menús accesibles Archivo/Exportar/Ver; si cambias etiquetas o IDs de UI, actualiza el script en el mismo commit.

## Reglas

- No bajes umbrales, no añadas exclusiones de cobertura ni uses `skip`/`xfail` para ocultar fallos.
- Toda corrección de bug entra con un test que falle antes y pase después.
- Mantén pruebas deterministas: sin fechas reales, sin red, sin orden dependiente de diccionarios no ordenados.
- Si cambias comportamiento o límites, actualiza `CHANGELOG.md` (`[Unreleased]`) y la documentación afectada.
