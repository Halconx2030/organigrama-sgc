---
name: SGC Dual Stack Parity
description: Contract-first workflow for any change to the SGC org chart monorepo. Use when editing apps/web-ts, apps/python-sgc, shared/schemas or shared/templates, or when a feature/fix must stay in parity between the Web TypeScript and Python stacks, including regenerating frozen OpenAPI and running all quality gates.
---

# SGC Dual Stack Parity

Guía operativa para cambios en el monorepo dual del Editor de Organigrama SGC. El objetivo es que Web TypeScript (`apps/web-ts`) y Python (`apps/python-sgc`) mantengan **paridad funcional y geométrica** bajo el contrato compartido `shared/schemas/sgc-workspace.schema.json` (`schemaVersion: 2`).

## 1. Mapa de paridad

| Capa | Web TypeScript | Python |
|---|---|---|
| Dominio puro | `apps/web-ts/src/domain/` | `apps/python-sgc/src/sgc_orgchart/domain/` |
| Layout SVG / paginación | `src/layout/` | `src/sgc_orgchart/layout/` |
| Estado / historial | `src/state/` (`store.ts`, `history.ts`) | `src/sgc_orgchart/application/` (`services.py`, `history.py`) |
| Persistencia | `src/persistence/` (IndexedDB v4) | `src/sgc_orgchart/infrastructure/` (SQLite + Alembic) |
| Exportadores | `src/exporters/` | `src/sgc_orgchart/exporters/` |
| UI | `src/ui/`, entrada `src/main.ts` | `src/sgc_orgchart/ui/`, vistas en `ui/views/*`, fachada `ui/pages.py` |
| API | — (sin API) | `src/sgc_orgchart/api/` + `openapi.json`/`openapi-freeze.json` |
| Contrato | `shared/schemas/*`, `tests/contract/` | `shared/schemas/*`, `tests/contract/` |

Web TS es la **UI canónica** (multipágina, Excel/CSV, menú contextual, panel Revisar); Python es **escritorio + API local** con OpenAPI congelado. Aun así, toda capacidad de dominio debe existir en ambos stacks salvo justificación explícita.

## 2. Contrato primero

1. Lee `shared/schemas/sgc-workspace.schema.json` y los fixtures afectados: `golden-trees.json` (geometría), `diff-fixtures.json` (diff estructural), `validation-fixtures.json` (validación documental) y `shared/templates/*.json` (plantillas).
2. Si agregas campos: opcionales y retrocompatibles con `v1`/`v2`; documenta restricciones (p. ej. `vacancies <= positions`, `holder` máx. 120). Actualiza el esquema JSON Schema 2020-12 y los tipos TS/Python.
3. Mantén los fixtures como fuente de verdad y vuelve a validarlos en **ambos** stacks (`apps/web-ts/tests/contract/`, `apps/python-sgc/tests/contract/`). Normaliza textos sin acentos cuando aplique.

## 3. Implementación en ambos stacks

- **Lógica pura primero**: implementa en `domain`/`layout` de TS y Python con las mismas fórmulas, constantes y orden determinista (preorden en diff, paginación por subárboles).
- **Estado/persistencia**: en Web respeta `flush()`/debounce e historial limpio al reemplazar/eliminar empresas, IDs UUID y respaldo de payload corrupto de IndexedDB. En Python respeta servicio por petición/cliente, `RLock`, historial compartido y guardado incremental que preserva `chart_revisions`; usa migración Alembic nueva si cambia el esquema SQLite (nunca edites una migración ya aplicada si ya fue publicada).
- **Exports**: cualquier campo nuevo visible (p. ej. titular/dotación/vacantes) debe aparecer en PDF, PNG, SVG y Excel/CSV de ambos stacks.
- **UI**: mantén etiquetas/IDs existentes que usa el E2E (menús Archivo/Exportar/Ver, etc.), accesibilidad (`role="dialog"`, `aria-modal`, foco atrapado/restaurado, alternativa `Alt+↑/↓` al arrastre) y textos en español.
- **No rompas lo offline**: sin CDNs, fuentes remotas ni llamadas de red; fuentes vía `@fontsource/inter`.

## 4. API Python y OpenAPI congelado

Solo si cambias rutas, modelos o esquemas de la API:

```powershell
cd apps/python-sgc
.\.venv\Scripts\python.exe scripts\freeze_openapi.py
.\.venv\Scripts\python.exe scripts\check_openapi_freeze.py
git add openapi.json openapi-freeze.json
```

Recuerda: `GET` es de solo lectura (sin cambiar empresa/organigrama activo ni escribir en SQLite); mutaciones con token opcional `SGC_API_TOKEN` (`X-SGC-Token`); límites 16 MB HTTP / 10 MB Excel / 5 MB JSON UI.

## 5. Pruebas

- Añade/actualiza pruebas espejo: `apps/web-ts/tests/<capa>/*.test.ts` (Vitest + jsdom) y `apps/python-sgc/tests/<capa>/test_*.py` (pytest).
- Cubre casos borde y retrocompatibilidad; no bajes umbrales ni excluyas archivos.
- Para UI usa los helpers existentes (`apps/python-sgc/tests/ui/ui_test_helpers.py`, `conftest.py`; en Web, jsdom + `axe-core`).
- Propiedades: Hypothesis en Python (`tests/domain/`).

## 6. Gates obligatorias antes de cerrar

```powershell
# Web
cd apps/web-ts
npm run typecheck
npm run lint
npm run test:coverage
npm run build
npm run build:singlefile

# Python
cd ..\python-sgc
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\mypy.exe src
.\.venv\Scripts\python.exe scripts\check_openapi_freeze.py
.\.venv\Scripts\pytest.exe
```

Criterios: cobertura Web ≥ 90 líneas / 88 ramas / 90 funciones / 90 statements (excluye `src/main.ts`); Python ≥ 95 % statements; ESLint `complexity <= 12` y sin `any`; `mypy --strict`; Ruff `C901 <= 12`, `line-length = 100`; cero CDNs en `dist-singlefile/index.html`.

## 7. Cierre documental

- Añade entrada en `CHANGELOG.md` bajo `[Unreleased]` (formato Keep a Changelog, en español).
- Actualiza `README.md`/`docs/` si cambian límites, comandos o comportamiento; actualiza `docs/PLAN_MEJORA_CONTINUA.md`/`MASTER_PLAN.md`/`MILESTONES.json` si corresponde a una tarea del plan.
- Commit con Conventional Commits en español, un tema por commit.

## Trampas frecuentes

- Olvidar el espejo Python o TS de una regla de dominio (los fixtures de paridad lo detectan).
- Cambiar la API y no regenerar `openapi.json`/`openapi-freeze.json`, o editarlos a mano.
- Redondear de forma distinta en layout/paginación entre TS y Python (rompe `golden-trees.json`).
- Hacer que el colapso de ramas afecte a las exportaciones (deben exportar el árbol completo).
- Añadir recursos externos que rompen el modo offline o el check del CI.
- Ignorar que `apps/python-sgc/.venv` es el entorno local; en CI se usa Python 3.14 y `pyproject.toml` fija mypy a 3.12.
