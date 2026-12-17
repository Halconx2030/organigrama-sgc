# 🏛️ MASTER PLAN: Editor de Organigrama SGC — Arquitectura Dual (Web TS + Python Moderno)

- **Plan ID:** `mp-sgc-orgchart-dual-2026`
- **Versión:** `1.0.0`
- **Fecha de Emisión:** `2026-11-27`
- **Orquestador:** Agente Central (Central Orchestrator)
- **Matriz de Hitos:** [MILESTONES.json](./MILESTONES.json)

---

## 1. 🎯 Objetivo de Negocio y Alcance

### 1.1 Objetivo Principal
Evolucionar el prototipo monolítico [editor_de_organigrama_sgc.html](./editor_de_organigrama_sgc.html) hacia un monorepo profesional con **dos implementaciones paralelas e interoperables**:
1. **`apps/web-ts`:** Aplicación web modular 100% offline con Vite, TypeScript estricto, Tailwind CSS v4 compilado, `@fontsource/inter`, IndexedDB (`idb`) y empaquetado `singlefile`.
2. **`apps/python-sgc`:** Aplicación Clean/Hexagonal en Python 3.14 con FastAPI, NiceGUI, SQLAlchemy + Alembic, exportación vectorial PDF A4 Landscape, PNG de alta resolución y libros Excel `.xlsx`.

### 1.2 En Alcance (In-Scope)
- [x] Paridad funcional 100% con el prototipo SGC A4 Horizontal (encabezado, firmas, control de cambios, motor SVG asimétrico sin solapamientos, drag & drop, undo/redo de 40 pasos).
- [x] Soporte **Multi-Empresa** aislado (`CompanyProfile`, `CompanyTheme`, múltiples organigramas por empresa).
- [x] Operación **100% Offline** sin dependencias de CDNs externos.
- [x] Contrato de intercambio compartido `schemaVersion: 2` (con migración automática desde `v1`).
- [x] Cobertura de pruebas `>= 85%`, complejidad cognitiva `<= 12` y CI/CD en GitHub Actions.

### 1.3 En Alcance Activo (Fase de Mejora Continua — hito M7)
Plan detallado: [docs/PLAN_MEJORA_CONTINUA.md](./docs/PLAN_MEJORA_CONTINUA.md). Incluye:
- [x] Higiene del repositorio/CI y refactor modular de `ui/pages.py`.
- [x] Cierre de huecos de cobertura Web/Python, test de congelación OpenAPI y E2E real portable.
- [x] Exportación multipágina A4 con "Página X de N".
- [x] Buscador de cargos, navegación por teclado, barra superior en menús accesibles y auditoría axe-core.
- [x] Cargos con titulares, dotación y vacantes (campos opcionales retrocompatibles en `schemaVersion: 2`).
- [x] Colapsar/expandir ramas, comparador visual de versiones (diff) y plantillas de industria / duplicado.
- [x] Benchmarks de rendimiento, endurecimiento de la API local y respaldos automáticos rotativos.

### 1.4 Fuera de Alcance Vigente
- Sincronización multiusuario en red o nube (el almacenamiento sigue siendo local por equipo).
- Edición colaborativa en tiempo real.

---

## 2. 🏗️ Decisiones de Arquitectura Global (ADRs)

- **Patrón Arquitectónico:** Monorepo con contrato compartido (`shared/schemas/`) y separación estricta de capas (`domain`, `layout`, `state`/`application`, `persistence`/`infrastructure`, `exporters`, `ui`/`api`).
- **ADR-01 (Contrato Compartido v2):** Ambas aplicaciones validan e intercambian archivos JSON bajo `shared/schemas/sgc-workspace.schema.json` (`schemaVersion: 2`) y mantienen retrocompatibilidad con respaldos `schemaVersion: 1`. El contrato y los fixtures de `golden-trees.json` se validan automáticamente con JSON Schema 2020-12 en Vitest (Ajv) y pytest (`jsonschema`).
- **ADR-02 (Paridad Geométrica Verificada):** El motor de layout SVG en TypeScript y en Python implementa exactamente las mismas constantes y fórmulas asimétricas, validadas contra `shared/schemas/golden-trees.json` en ambas suites de pruebas.
- **ADR-03 (Exportación PDF/PNG Multiplataforma en Python):** `pdf_exporter.py` usa ReportLab (A4 horizontal vectorial) y `png_exporter.py` usa Pillow para rasterizar el SVG, sin dependencias nativas de GTK, WeasyPrint ni resvg. El PDF registra una familia Unicode del sistema (Arial/DejaVu) cuando existe y recurre a Helvetica; los textos largos se recortan con elipsis midiendo el ancho real.
- **ADR-04 (API sin efectos en lecturas):** Los endpoints GET son de solo lectura: no cambian la empresa/organigrama activo ni persisten estado. Las mutaciones de contexto solo ocurren en POST/PUT/PATCH/DELETE.
- **ADR-05 (Concurrencia y auditoría):** La API crea un servicio por petición y NiceGUI uno por cliente, compartiendo un `RLock` y el historial. El repositorio guarda de forma incremental y preserva las revisiones existentes en lugar de reescribir toda la base.

---

## 3. ⛓️ Grafo de Dependencias Críticas

```mermaid
graph TD
    M0["M0: Gobernanza, Schemas y Scaffolding"] --> M1["M1: Dominio Puro + Multi-Empresa"]
    M1 --> M2["M2: Motor de Layout SVG Puro"]
    M2 --> M3["M3: Estado, Undo/Redo y Persistencia"]
    M3 --> M4["M4: Exportadores SVG, PNG, PDF y Excel"]
    M4 --> M5["M5: UI, API OpenAPI 3.1, CI y Empaquetado"]
```

---

## 4. 🛑 Criterios de Aceptación del Master Plan

1. Cero URLs externas (`cdn.tailwindcss.com`, `fonts.googleapis.com`) en producción.
2. Tipado estricto (`tsc --noEmit` y `mypy --strict`) con `0` errores.
3. Complejidad cognitiva `<= 12` (ESLint `complexity` y Ruff `C901`).
4. Cobertura de pruebas `>= 85%` en ambas aplicaciones (`vitest --coverage` y `pytest --cov-fail-under=85`).
5. Contrato OpenAPI 3.1 (`apps/python-sgc/openapi.json`) congelado con hash SHA-256 verificado en `openapi-freeze.json`.

---

## 5. ✅ Estado de Corrección (Revisión 2026-12)

Se ejecutó el plan [docs/PLAN_CORRECCION_17_HALLAZGOS.md](./docs/PLAN_CORRECCION_17_HALLAZGOS.md) sobre los 17 hallazgos del [REPORTE_REVISION_PROYECTO.html](./REPORTE_REVISION_PROYECTO.html):

| Área | Estado implementado |
|---|---|
| API Python | GET de solo lectura; servicio por petición/cliente con `RLock` e historial compartido; cierre ordenado de motor/repositorio. |
| Persistencia Python | Guardado incremental por empresa/organigrama; revisiones existentes preservadas; sin `DELETE` global de tablas. |
| Persistencia Web | Autoguardado con debounce y `flush()`; historial limpio al reemplazar/eliminar empresas; IDs UUID; respaldo de payload corrupto de IndexedDB con advertencia. |
| Exportación Web | PDF A4 horizontal generado localmente (sin `window.print()`); límite de dimensiones/memoria para PNG 2×. |
| UI/A11y | Modales con `role=dialog`, `aria-modal`, foco atrapado/restaurado; alternativa de teclado (`Alt+↑/↓`) al arrastre; impresión sin recorte silencioso. |
| Seguridad | Límite de cuerpo HTTP (16 MB), Excel 10 MB, JSON UI 5 MB; validación de extensión y protección zip-bomb/paquete `.xlsx`. |
| Calidad | Cobertura Web ≥85% en las cuatro métricas; Python mide también `ui/main.py` y `ui/pages.py`; contrato compartido validado en ambos stacks. |

Límites conocidos: exportación multipágina A4 con «Página X de N» y escalado automático por página, PDF Python dependiente de fuentes Unicode del sistema (reserva Helvetica), y persistencia local sin sincronización multiusuario.

## 6. 🔄 Mejora Continua (hito M7, iniciado 2026-12-16)

El plan [docs/PLAN_MEJORA_CONTINUA.md](./docs/PLAN_MEJORA_CONTINUA.md) organiza las 22 mejoras identificadas en 5 fases (higiene/CI, calidad/contrato, UX/producto inmediato, producto avanzado y plataforma). El avance por tarea se registra en la matriz de ese documento y en `CHANGELOG.md`.



**Fase 4 completada (2026-12-16):** benchmarks documentados en `docs/RENDIMIENTO.md`, endurecimiento de la API local (validación de `Origin`/`Referer`, CORS local explícito y token opcional `SGC_API_TOKEN` para mutaciones), y respaldos automáticos rotativos (últimos 5) en Web (IndexedDB v4 `auto_backups`) y Python (`data/backups`) con modal «Respaldos automáticos». Verificación: Web 232 tests (40 archivos, umbral 90/88/90/90) y Python 150 tests (97.06 % statements, `ruff`/`mypy --strict` OK); OpenAPI congelado sin cambios; ejecutables y E2E revalidados.

Licencia: el proyecto se distribuye bajo la **Apache License 2.0** (`LICENSE` y `NOTICE` en la raíz del repositorio); el resto del plan se ejecuta con normalidad.

**Release 2.1.0 (2026-12-17):** versión 2.1.0 en ambos stacks y OpenAPI (`info.version`, hash congelado `2aa63ec4…c901a4a`), licencia Apache 2.0, tags anotados `v1.0.0`/`v2.0.0`/`v2.1.0`, ejecutables de `releases/` reconstruidos y E2E real revalidado.
