# Changelog

Todos los cambios relevantes de este proyecto se documentan en este archivo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado semántico.

## [Unreleased]

### Añadido
- Plan detallado de mejora continua (`docs/PLAN_MEJORA_CONTINUA.md`) con 5 fases (22 mejoras).
- Hito `M6` (corrección de los 17 hallazgos) y `M7` (mejora continua) en `MILESTONES.json`.
- `.gitattributes` para normalizar finales de línea (LF en el repo, CRLF en scripts Windows).
- `CHANGELOG.md`.

### Cambiado
- CI: `pytest -W error::ResourceWarning`, verificación de congelación OpenAPI y job opcional de empaquetado Windows.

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
