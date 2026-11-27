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
- [ ] Soporte **Multi-Empresa** aislado (`CompanyProfile`, `CompanyTheme`, múltiples organigramas por empresa).
- [ ] Operación **100% Offline** sin dependencias de CDNs externos.
- [ ] Contrato de intercambio compartido `schemaVersion: 2` (con migración automática desde `v1`).
- [ ] Cobertura de pruebas `>= 85%`, complejidad cognitiva `<= 12` y CI/CD en GitHub Actions.

### 1.3 Fuera de Alcance (Out-of-Scope - Fase 2.1)
- Cargos con titulares y dotación/headcount.
- Colapsar/expandir ramas y sub-organigramas.
- Comparador visual (`diff`) de versiones y plantillas de industria.

---

## 2. 🏗️ Decisiones de Arquitectura Global (ADRs)

- **Patrón Arquitectónico:** Monorepo con contrato compartido (`shared/schemas/`) y separación estricta de capas (`domain`, `layout`, `state`/`application`, `persistence`/`infrastructure`, `exporters`, `ui`/`api`).
- **ADR-01 (Contrato Compartido v2):** Ambas aplicaciones validan e intercambian archivos JSON bajo `shared/schemas/sgc-workspace.schema.json` (`schemaVersion: 2`) y mantienen retrocompatibilidad con respaldos `schemaVersion: 1`.
- **ADR-02 (Paridad Geométrica Verificada):** El motor de layout SVG en TypeScript y en Python implementa exactamente las mismas constantes y fórmulas asimétricas, validadas contra `shared/schemas/golden-trees.json`.
- **ADR-03 (Exportación PDF/PNG Multiplataforma en Python):** `pdf_exporter.py` y `png_exporter.py` utilizan `WeasyPrint` / `resvg-py` cuando sus dependencias nativas están disponibles, y cuentan con motores vectoriales/raster puros en `ReportLab` y `Pillow` para garantizar ejecución determinista en Windows sin GTK.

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
