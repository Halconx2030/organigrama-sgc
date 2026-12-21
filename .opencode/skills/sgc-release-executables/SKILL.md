---
name: SGC Release Executables
description: Prepare a release of the SGC org chart monorepo. Use when bumping the version, updating CHANGELOG.md, creating annotated git tags, rebuilding Windows executables (Web singlefile + C# launcher and Python PyInstaller) into releases/, or running the real Playwright E2E script.
---

# SGC Release Executables

Workflow para publicar una versión del Editor de Organigrama SGC y reconstruir los ejecutables de doble clic en `releases/`.

## 1. Prerrequisitos

- Árbol limpio y gates en verde (`sgc-dual-stack-parity`): Web y Python completos.
- E2E solo aplica tras recompilar ejecutables; `releases/` está ignorado por git y **no se commitea**.
- GitHub CLI (`gh`) autenticado para releases/etiquetas remotas si aplica.

## 2. Bump de versión sincronizado

Actualiza la misma versión en todos estos puntos (la release 2.1.0 lo hizo así):

1. `apps/web-ts/package.json` → `version` (y `package-lock.json` con `npm install --package-lock-only` si hace falta).
2. `apps/python-sgc/pyproject.toml` → `[project] version`.
3. `apps/python-sgc/src/sgc_orgchart/__init__.py` → `__version__`.
4. `apps/python-sgc/src/sgc_orgchart/api/app.py` → `FastAPI(... version="X.Y.Z")`.
5. Regenera el OpenAPI congelado para que `info.version` y el hash queden al día:

```powershell
cd apps/python-sgc
.\.venv\Scripts\python.exe scripts\freeze_openapi.py
.\.venv\Scripts\python.exe scripts\check_openapi_freeze.py
```

## 3. Changelog y documentación

- Mueve lo pendiente de `[Unreleased]` en `CHANGELOG.md` a `## [X.Y.Z] - YYYY-MM-DD` (Keep a Changelog, español) y deja `[Unreleased]` vacío si aplica.
- Revisa `README.md` (versión/estado/hashes citados), `MASTER_PLAN.md`, `MILESTONES.json` y `docs/PLAN_MEJORA_CONTINUA.md` si mencionan versión, tests o hash.
- Verifica que `LICENSE`/`NOTICE` sigan presentes (Apache-2.0).

## 4. Recompilar ejecutables Windows

```powershell
# Web: singlefile + launcher C# (csc.exe .NET Framework 4.x, recurso embebido index.html)
powershell -ExecutionPolicy Bypass -File apps/web-ts/scripts/build_executable.ps1

# Python: PyInstaller --onedir --windowed (NiceGUI + pywebview + FastAPI + SQLite)
# Requiere apps/python-sgc/.venv; instala pyinstaller y pywebview en el venv
powershell -ExecutionPolicy Bypass -File apps/python-sgc/scripts/build_executable.ps1
```

Salidas esperadas en `releases/`:

- `web-ts/OrganigramaSGC_Web.exe` y `web-ts/OrganigramaSGC_Web_Offline.html`
- `python-sgc/OrganigramaSGC_Python/OrganigramaSGC_Python.exe`
- Accesos directos `OrganigramaSGC_Web.lnk` y `OrganigramaSGC_Python.lnk`

El script Python copia `nicegui`, `alembic`, `alembic.ini` y `shared/templates` dentro del paquete; si añades datos empaquetados nuevos, actualiza `--add-data` en el script. El launcher Web usa `launcher/WebLauncher.cs` (ventana dedicada sin barra de direcciones, perfil en `data/web_profile`).

## 5. E2E real portable (Playwright)

```powershell
cd apps/python-sgc
.\.venv\Scripts\pip.exe install -e ".[dev,e2e]"
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe scripts\run_real_e2e.py
```

- Prueba los **ejecutables compilados** (HTML offline y `.exe` Python), no los servidores de desarrollo.
- Detecta Edge/Chrome/Chromium; se puede forzar con `SGC_E2E_BROWSER` (canal de Playwright).
- Artefactos en `%TEMP%\sgc-e2e` (override con `SGC_E2E_ARTIFACTS`).
- Puertos por defecto: Web `18981` (`SGC_E2E_WEB_PORT`), Python `18991` (`SGC_E2E_PY_PORT`).
- Si el E2E falla por cambio de UI, actualiza el script si el cambio es intencional y vuelve a ejecutar; no dejes pasos rotos.
- En CI el E2E solo corre en `workflow_dispatch` dentro del job `package-windows`; `push` de tags `v*` empaqueta y sube `releases/` como artefacto.

## 6. Commit, tag y publicación

```powershell
git add -A
git commit -m "chore(release): prepare vX.Y.Z"
git tag -a vX.Y.Z -m "vX.Y.Z - <resumen breve>"
git push origin main
git push origin vX.Y.Z
```

- Tags anotados existentes: `v1.0.0`, `v2.0.0`, `v2.1.0` (formato `vX.Y.Z - descripción`).
- Si se usa GitHub Release: `gh release create vX.Y.Z --title ... --notes-file ...` adjuntando los artefactos de `releases/` si corresponde (no commitearlos).

## Checklist final

- [ ] Versión sincronizada en `package.json`, `pyproject.toml`, `__init__.py`, `api/app.py`.
- [ ] `openapi.json` y `openapi-freeze.json` regenerados y verificados.
- [ ] `CHANGELOG.md` actualizado y fecha correcta.
- [ ] Gates Web y Python en verde tras el bump.
- [ ] Ambos ejecutables reconstruidos y `.lnk` creados.
- [ ] E2E real ejecutado con `ALL_E2E_PASSED` (o incidencias documentadas).
- [ ] Commit `chore(release): prepare vX.Y.Z` y tag anotado `vX.Y.Z` empujados.
