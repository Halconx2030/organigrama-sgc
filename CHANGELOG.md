# Changelog

Todos los cambios relevantes de este proyecto se documentan en este archivo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado semántico.

## [Unreleased]

### Añadido
- Arrastre libre de cargos con el ratón en ambos stacks (Web TypeScript y Python): el cuadro sigue al puntero con vista previa, los conectores se actualizan como curvas Bézier, y la posición manual (`position: {x, y}` opcional en `OrgNode`, esquema v2 retrocompatible) se persiste con Deshacer/Rehacer. Al soltar sobre otro cargo manteniendo **Shift** se reasigna la jerarquía (limpiando posiciones del subárbol movido).
- Acción «Restablecer posiciones» en el menú Ver de ambas interfaces para volver al auto-layout, con igual comportamiento en Web y Python.
- Exportaciones SVG/PDF/PNG y paginación conscientes de las posiciones manuales (con conectores Bézier equivalentes en ambos stacks y en el fallback Pillow), y pruebas nuevas de dominio, layout, exportadores, estado/servicios, drag&drop y UI.
- Vista previa A4 multipágina en Web TypeScript: una hoja por página con numeración, zoom y edición delegada en todas las páginas; exportación e importación Excel (`.xlsx`) y CSV con cabecera de Cargos y metadatos SGC; menú contextual de cargo (clic derecho / `Shift+F10`) con agregar, duplicar rama y eliminar con confirmación.
- Panel «Revisar» y validación documental compartida: función pura `validateChart` / `validate_chart` en ambos stacks con fixture común `shared/schemas/validation-fixtures.json` para títulos vacíos o duplicados, dotación sin titular, vacantes sin cubrir, metadatos obligatorios y control de cambios; avisos con salto directo al cargo o a Datos SGC. Rol de producto definido: Web TypeScript es la **UI canónica** y Python es **escritorio + API local** con OpenAPI congelado.
- Pruebas: Web 319 tests (50 archivos, 99.36 % líneas / 93.24 % ramas / 99.79 % funciones, umbral 90/88/90/90) y Python 182 tests (97.47 % statements); OpenAPI regenerado y congelado con hash `3191284c9469dcbabbe909d2997ef380e1c8008a2be504b92b559cf5170c91d7`.


## [2.1.0] - 2026-12-17

### Añadido
- Plan detallado de mejora continua (`docs/PLAN_MEJORA_CONTINUA.md`) con 5 fases (22 mejoras).
- Hito `M6` (corrección de los 17 hallazgos) y `M7` (mejora continua) en `MILESTONES.json`.
- `.gitattributes` para normalizar finales de línea (LF en el repo, CRLF en scripts Windows).
- `CHANGELOG.md`.
- Pruebas de cobertura ampliadas: Web 129 tests (99.12 % líneas / 97.20 % ramas) y Python 76 tests (95.63 % statements).
- Test de contrato de congelación OpenAPI (`tests/contract/test_openapi_freeze.py`).
- Extra opcional `[e2e]` con Playwright y E2E portable (`SGC_E2E_ARTIFACTS`, detección Edge/Chrome/Chromium).
- Módulos `ui/views/*` en Python (fachada `ui/pages.py` reducida de 715 a 126 líneas).
- Exportación PDF multipágina A4 con numeración "Página X de N", pie de continuación y paginación determinista por subárboles (`layout/pagination.ts` y `layout/pagination.py`, fixture compartido `largeTree41`) en ambos stacks.
- Buscador de cargos con Ctrl+F sin distinción de acentos, ruta jerárquica y selección/centrado en ambos stacks; navegación del organigrama por teclado con flechas y Enter en el SVG.
- Menús accesibles Archivo / Exportar / Ver en la barra superior de ambas interfaces, conservando los controles existentes.
- Tarjeta de onboarding descartable, aviso de estado vacío, indicador de páginas A4 e indicador "Guardado ✓" (con estados Guardando… / Error al guardar).
- Auditoría de accesibilidad automatizada con axe-core en Web y etiquetas ARIA adicionales en diálogos, modales e inspector en ambos stacks.
- Preferencias de UI en IndexedDB (versión 2) con almacén `preferences` para recordar el descarte del onboarding.
- Pruebas nuevas Fase 2: Web 175 tests (~99 % líneas) y Python 95 tests (96.12 % statements), incluyendo paginación, búsqueda, onboarding, menús, estado de guardado y PDF multipágina.
- Campos opcionales de titular (`holder`, máx. 120), dotación (`positions`) y vacantes (`vacancies`) en `OrgNode` (schema v2 retrocompatible, validación `vacancies <= positions`) en ambos stacks: sección "Titular y dotación" con validación en vivo en el inspector, subtítulo/badge/estado vacante en tarjetas SVG, columnas nuevas en Excel Python (import retrocompatible con libros de 6 columnas), exportación JSON con `exclude_none`, fixture compartido `staffingTree` y OpenAPI regenerado.
- Colapso y expansión de ramas como estado de vista no persistido (`collapsedNodeIds` en Web y estado de página en Python): layout y SVG con badge `+N` de descendientes ocultos, comandos "Colapsar rama / Expandir todo / Colapsar todo" en el menú Ver, doble clic en tarjetas SVG, atajo `C`, expansión automática al seleccionar/agregar/reasignar y exportaciones siempre con el árbol completo en ambos stacks.
- Pruebas P-04: Web 196 tests (30 archivos, 99.40 % líneas / 97.10 % ramas / 99.60 % funciones) y Python 121 tests (96.72 % statements), cubriendo lógica de colapso, geometría/SVG, teclado, doble clic, UI simulada y paridad de exports completos.
- Pruebas P-03: Web 182 tests (99.38 % líneas / 96.86 % ramas) y Python 109 tests (96.58 % statements), cubriendo dominio, validadores, layout/SVG, inspector, Excel y contrato compartido.

- Comparador estructural de versiones (`diffTrees` en Web y `diff_trees` en Python) con fixture compartido `shared/schemas/diff-fixtures.json`: altas, bajas, movimientos y cambios de campos (título, estilo, tipo, titular, dotación y vacantes) en orden preorden determinista.
- Revisiones persistidas con snapshot completo del organigrama y metadatos: columnas `org_tree_json`/`doc_meta_json` en `chart_revisions` con migración Alembic `0002_revision_snapshots`, captura automática al guardar cambios y restauración conservando Deshacer; endpoints GET de solo lectura `/api/v1/companies/{company_id}/charts/{chart_id}/revisions` y `/revisions/{revision_id}` (OpenAPI regenerado).
- Web: IndexedDB versión 3 con almacén `revisions` (deduplicación por contenido y poda de las 30 más recientes por organigrama), captura de snapshots al inicializar y guardar, y botón "Comparar versiones" en el menú Ver.
- Modal "Comparar versiones" en ambos stacks: selector de versión base, resumen visual coloreado (añadidos en verde, eliminados en rojo, movidos/modificados en ámbar) y acción "Restaurar esta versión" con confirmación.
- Pruebas P-05: Web 210 tests (33 archivos, ~99 % líneas/ramas) y Python 131 tests (96.89 % statements), incluyendo paridad del diff con fixture compartido, persistencia/round-trip de revisiones, GET sin mutación de estado activo, restauración con Undo y modal accesible.

- Plantillas de industria compartidas en `shared/templates/` (Manufactura, Salud, Retail, Servicios) con árbol y metadatos SGC validados contra el esquema v2.
- Clonado profundo con IDs nuevos (`cloneTreeWithNewIds` en Web y `clone_tree_with_new_ids` en Python), usado al duplicar organigramas (`Copia de ...`) y empresas completas, manteniendo independencia total entre original y copia.
- Creación de organigramas desde plantilla en el modal "Nuevo organigrama" (selector de plantilla y nombre opcional) y botones "Duplicar" para organigrama y empresa con feedback en ambos stacks.
- Pruebas P-06: Web 219 tests (36 archivos, ~99 % líneas/ramas) y Python 140 tests (96.96 % statements), cubriendo plantillas contra el esquema compartido, clonado de IDs, duplicados, diálogos y feedback UI; E2E portable actualizado a los nuevos modales.

- Benchmarks de rendimiento (E-01): `tests/bench/layout-perf.test.ts` en Web (301 nodos: layout 0.6 ms, render 3.0 ms; presupuestos <100/<300 ms) y `tests/bench/test_layout_perf.py` marcado `slow` en Python (301 nodos: layout 2.7 ms, paginación 5.4 ms, PDF 152 ms en 79 páginas); resultados y comandos en `docs/RENDIMIENTO.md`.
- Endurecimiento de la API local (E-02): validación de `Origin`/`Referer` locales (403 para orígenes externos), CORS restringido a loopback y token opcional `SGC_API_TOKEN` (`X-SGC-Token`, 401 en mutaciones si no coincide), con pruebas de seguridad.
- Respaldos automáticos rotativos (E-03): Web guarda copias en IndexedDB v4 (`auto_backups`, máximo 5) antes de Restaurar Base/importar/reemplazar; Python usa `BackupManager` en `data/backups` (máximo 5) antes de reset/importar/reemplazar/restaurar; ambos stacks exponen el modal «Respaldos automáticos» para descargar y restaurar con confirmación.
- Pruebas Fase 4: Web 232 tests (40 archivos, ~99 % líneas/ramas, umbral 90/88/90/90) y Python 150 tests (97.06 % statements, `ruff`/`mypy --strict` OK, 59 archivos); OpenAPI congelado sin cambios (`ecd97952…a29221e8`).
- Licencia **Apache License 2.0** (`LICENSE` y `NOTICE` en la raíz del repositorio) con metadatos `license` en `apps/web-ts/package.json`, `apps/web-ts/package-lock.json` y `apps/python-sgc/pyproject.toml` (setuptools ≥ 77), más referencias actualizadas en `README.md` y `MASTER_PLAN.md`; tags anotados `v1.0.0` y `v2.0.0`.

### Cambiado
- Versión **2.1.0** en Web (`package.json`/`package-lock.json`) y Python (`pyproject.toml`, `__version__` y API FastAPI); `openapi.json`/`openapi-freeze.json` regenerados con `info.version` 2.1.0 y SHA-256 `2aa63ec4…c901a4a`; ejecutables de `releases/` reconstruidos y E2E real revalidado.
- CI: `pytest -W error::ResourceWarning`, cubre 95 % en Python, verificación de congelación OpenAPI, job opcional de empaquetado Windows y E2E en `workflow_dispatch`.
- Umbrales Web elevados a 90/88/90/90 (líneas/ramas/funciones/sentencias); eliminado ruido `Not implemented: navigation` en tests de exportadores.
- E2E real sin rutas fijas de máquina; artefactos en carpeta temporal y puertos configurables, actualizado para abrir los menús desplegables.
- Formulario de metadatos SGC en Python y Web con etiquetas ARIA en campos de versión y botones de eliminación.

## [2.0.0] - 2026-12-11

### Corregido
- 17 hallazgos de la revisión técnica en `apps/web-ts` y `apps/python-sgc`:
  - API Python: GET de solo lectura, servicio por petición/cliente con `RLock`, cierre ordenado de recursos.
  - Persistencia Python incremental con preservación de revisiones; persistencia Web con debounce, `flush()` y respaldo de payload corrupto.
  - Exportación PDF local A4 horizontal (sin `window.print()`), límites de memoria/dimensiones en PNG.
  - Accesibilidad de modales (`role=dialog`, `aria-modal`, foco atrapado/restaurado) y alternativa de teclado al arrastre.
  - Límites de subida (16 MB HTTP, 10 MB Excel, 5 MB JSON UI) y protección frente a archivos corruptos/zip-bomb.
  - Cobertura Web ≥ 85 % en líneas, ramas, funciones y sentencias; Python incluye `ui/main.py` y `ui/pages.py`.
  - Contrato compartido `schemaVersion: 2` validado con JSON Schema 2020-12 en ambos stacks.
- Dependencias actualizadas y sitio de reporte de revisión (`REPORTE_REVISION_PROYECTO.html`).

## [1.0.0] - 2026-11-27

### Añadido
- Prototipo monolítico de referencia `editor_de_organigrama_sgc.html`.
- Arquitectura dual inicial (monorepo `apps/web-ts` y `apps/python-sgc`).
- Plan maestro (`MASTER_PLAN.md`), hitos (`MILESTONES.json`), esquema compartido y fixtures de paridad.
- Exportación SVG, PNG, PDF A4 horizontal y Excel; soporte multi-empresa y respaldo JSON.
