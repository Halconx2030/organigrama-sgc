# Plan de Evolución a Arquitectura Modular — Fase 2 (Vite + TypeScript + Tailwind Offline + Vitest)

> **Estado:** Mejora futura planificada (propuesta técnica lista para ejecutar).  
> **Aplicación actual:** [../editor_de_organigrama_sgc.html](../editor_de_organigrama_sgc.html)

---

## 1. Resumen Ejecutivo (Español / English)

### Español
El **Editor de Organigrama SGC** funciona actualmente como un prototipo monolítico autocontenido de **1.884 líneas** (~94,5 KB) y **55 funciones** en un único archivo HTML. Aunque esta modalidad permite abrir la herramienta con doble clic mediante `file://`, presenta limitaciones estructurales importantes: dependencia de internet para cargar Tailwind CSS y Google Fonts desde CDN, ausencia de tipado estático, almacenamiento limitado a una única empresa en `localStorage`, imposibilidad de ejecutar pruebas unitarias automatizadas sobre el motor geométrico SVG y acoplamiento entre lógica de dominio, estado y manipulación directa del DOM.

Este documento define el plan técnico para evolucionar el proyecto hacia una **arquitectura modular formal** basada en **Vite + TypeScript estricto + Tailwind CSS compilado offline + Vitest + Git/CI**, incorporando **soporte Multi-Empresa sobre IndexedDB (`idb`)** y dos modos **Autoejecutables sin instalación**: un HTML único portable (`vite-plugin-singlefile`) y un ejecutable nativo ligero con **Tauri v2**.

### English
The **SGC Org Chart Editor** currently operates as a self-contained monolithic prototype spanning **1,884 lines** (~94.5 KB) and **55 functions** in a single HTML file. While this enables zero-setup execution via `file://`, it introduces structural constraints: runtime reliance on external CDNs for Tailwind CSS and Google Fonts, lack of static type safety, single-company `localStorage` persistence, inability to run automated unit tests against the SVG layout engine, and tight coupling between domain rules, state management, and direct DOM manipulation.

This plan outlines the migration path toward a **formal modular architecture** powered by **Vite + strict TypeScript + offline-compiled Tailwind CSS + Vitest + Git/CI**, adding **Multi-Company management over IndexedDB (`idb`)** and two **zero-install Self-Executable** distribution modes: a portable single-file HTML (`vite-plugin-singlefile`) and a lightweight native desktop binary via **Tauri v2**.

### Diagnóstico Cuantitativo del Estado Actual

| Métrica | Valor Actual (`editor_de_organigrama_sgc.html`) | Estado Objetivo (Fase 2) |
| :--- | :--- | :--- |
| Tamaño del archivo principal | **1.884 líneas** (~94,5 KB) | Módulos focalizados (< 250 líneas/archivo) |
| Cantidad de funciones | **55 funciones** en un único `<script>` | Módulos desacoplados con SRP |
| Dependencias en tiempo de ejecución | CDN Tailwind + Google Fonts (requiere internet) | **100% Offline** (CSS y fuentes empaquetadas) |
| Seguridad de tipos | JavaScript dinámico sin verificación | TypeScript `strict: true` (cero `any`) |
| Cobertura de pruebas automatizadas | **0%** (verificación manual / ad-hoc) | **>= 85%** en dominio, layout y estado |
| Complejidad y calidad estática | Sin linter ni Quality Gate automatizado | ESLint + Vitest + SonarQube MQR (`<= 12`) |

---

## 2. Justificación: ¿Por qué realizar este cambio?

1. **Operación 100% Offline Real:** Hoy la interfaz visual depende de `https://cdn.tailwindcss.com` y `fonts.googleapis.com`. En redes corporativas restringidas o entornos sin internet, el diseño se degrada. Compilar Tailwind CSS y `@fontsource/inter` con Vite elimina toda dependencia externa en runtime.
2. **Mantenibilidad y Principio de Responsabilidad Única (SRP):** Con **1.884 líneas** y **55 funciones**, cualquier cambio en el motor de layout, exportación o modal SGC convive en el mismo ámbito global. Separar por capas (`domain`, `layout`, `state`, `persistence`, `exporters`, `ui`) reduce el riesgo de regresiones.
3. **Tipado Estricto en Fronteras:** TypeScript con `strict: true` previene errores silenciosos al manipular árboles jerárquicos, normalizar JSON importado o leer desde `localStorage`.
4. **Pruebas Unitarias Deterministas del Motor SVG:** El algoritmo asimétrico (`computeSubtreeMetrics`, `assignCoordinates`, `wrapTextLines`, `computeAdaptiveFontSize`) es lógica matemática pura. Extraerlo a módulos sin DOM permite ejecutar suites rápidas en **Vitest** que garanticen **0 solapamientos** ante cualquier combinación de nodos de línea y *Staff*.
5. **Cumplimiento SonarQube MQR:** Descomponer las funciones permite mantener una complejidad cognitiva `<= 12`, duplicación `< 3%` y cero deuda técnica oculta.
6. **CI/CD y Portabilidad Preservada:** GitHub Actions validará automáticamente `typecheck`, `lint`, `test --coverage` y `build` en cada `push`/`PR`. Adicionalmente, mediante `vite-plugin-singlefile`, se puede seguir generando un único `dist/index.html` portable si el usuario final lo necesita.

---

## 3. Comparativa Técnica: Prototipo Actual vs. Arquitectura Modular

| Dimensión | Prototipo Actual (Fase 1 + 3) | Arquitectura Modular (Fase 2) |
| :--- | :--- | :--- |
| **Estructura** | Monolito HTML (`<style>` + HTML + `<script>`) | Capas limpias (`domain`, `layout`, `state`, `persistence`, `exporters`, `ui`) |
| **Estilos y Fuentes** | Tailwind CDN v3 + Google Fonts en línea | Tailwind v3/v4 compilado + `@fontsource/inter` local |
| **Validación de Datos** | Funciones `normalizeMeta` / `normalizeTree` en JS | Contratos TypeScript + validación estricta en frontera |
| **Pruebas** | Script externo temporal en `vm` | Suite integrada `Vitest` con cobertura `v8` (`>= 85%`) |
| **Build y Distribución** | Archivo único editable a mano | `vite build` optimizado (multi-archivo o `singlefile`) |
| **Control de Calidad** | Revisión manual | `tsc --noEmit`, ESLint, Vitest y GitHub Actions |

---

## 4. Arquitectura Objetivo y Estructura de Carpetas

La arquitectura aplica **Inversión de Dependencias**: las capas centrales (`domain` y `layout`) son funciones puras en TypeScript sin ninguna referencia a `window`, `document` o `localStorage`.

```text
organigrama-sgc/
├── .github/
│   └── workflows/
│       └── ci.yml                 # Lint, Typecheck, Vitest (>=85%) y Build
├── public/                        # Activos estáticos (favicon, etc.)
├── src/
│   ├── domain/
│   │   ├── types.ts               # Interfaces OrgNode, DocumentMeta, PositionedNode
│   │   ├── defaults.ts            # DEFAULT_ORG_DATA y DEFAULT_META
│   │   ├── validators.ts          # normalizeTree, normalizeMeta, sanitizeNode
│   │   └── tree-ops.ts            # findNodeAndParent, isDescendant, moveSibling, reparent
│   ├── layout/
│   │   ├── constants.ts           # BOX_W, BOX_H, STAFF_W, STAFF_H, H_GAP, etc.
│   │   ├── metrics.ts             # computeSubtreeMetrics, assignCoordinates
│   │   ├── text-fit.ts            # wrapTextLines, computeAdaptiveFontSize
│   │   └── svg-builder.ts         # buildOrgChartSvg, createNodeBoxSVG, buildStandaloneSvg
│   ├── state/
│   │   ├── store.ts               # Estado reactivo central y suscripciones
│   │   └── history.ts             # Undo / Redo (MAX_UNDO_HISTORY = 40)
│   ├── persistence/
│   │   ├── storage.ts             # saveStateToStorage, loadStateFromStorage
│   │   └── json-io.ts             # exportToJSON, parseImportedJSON
│   ├── exporters/
│   │   ├── svg-exporter.ts        # Descarga .svg autónomo
│   │   ├── png-exporter.ts        # Renderizado Canvas 2x a .png
│   │   └── pdf-exporter.ts        # Preparación e impresión A4 landscape
│   ├── ui/
│   │   ├── inspector.ts           # Panel lateral de edición y reordenamiento
│   │   ├── meta-modal.ts          # Modal SGC, borrador de versiones y logo
│   │   ├── confirm-modal.ts       # Modal reutilizable de confirmación
│   │   ├── drag-drop.ts           # Interacción pointer drag-and-drop en SVG
│   │   ├── zoom-controls.ts       # changeZoom, fitZoom, applyZoom
│   │   └── toast.ts               # Notificaciones no bloqueantes
│   ├── styles/
│   │   └── main.css               # Directivas Tailwind + @media print A4
│   └── main.ts                    # Punto de entrada y cableado de dependencias
├── tests/
│   ├── domain/
│   │   ├── validators.test.ts
│   │   └── tree-ops.test.ts
│   ├── layout/
│   │   ├── metrics.test.ts        # Pruebas geométricas de 0 solapamientos
│   │   └── text-fit.test.ts
│   └── state/
│       └── history.test.ts
├── index.html
├── package.json
├── tsconfig.json
├── tailwind.config.ts
└── vite.config.ts
```

### Diagrama de Dependencias entre Capas

```mermaid
flowchart TD
    UI["src/ui/* (DOM, Eventos, Drag & Drop)"] --> State["src/state/* (Store, Undo/Redo)"]
    UI --> Exporters["src/exporters/* (SVG, PNG, PDF)"]
    UI --> Layout["src/layout/* (Métricas SVG, Text-Fit)"]
    State --> Domain["src/domain/* (Tipos, Árbol, Validadores)"]
    State --> Persistence["src/persistence/* (localStorage, JSON)"]
    Persistence --> Domain
    Exporters --> Layout
    Layout --> Domain
```

---

## 5. Mapeo de Migración de las 55 Funciones Actuales

| Capa Destino | Módulo | Funciones Actuales a Migrar |
| :--- | :--- | :--- |
| **Domain** | `src/domain/validators.ts` | `cloneDeep`, `normalizeMeta`, `normalizeTree`, `sanitizeNode` |
| **Domain** | `src/domain/tree-ops.ts` | `findNodeAndParent`, `isDescendant`, `moveSelectedNodeSibling`, `reparentNode`, `addChildNode` |
| **Layout** | `src/layout/metrics.ts` | `computeSubtreeMetrics`, `assignCoordinates`, `scanBounds` |
| **Layout** | `src/layout/text-fit.ts` | `wrapTextLines`, `computeAdaptiveFontSize` |
| **Layout** | `src/layout/svg-builder.ts` | `escapeHtml`, `createNodeBoxSVG`, `drawNodeRecursive`, `renderOrgChart`, `buildStandaloneSvgString` |
| **State** | `src/state/history.ts` | `pushUndoSnapshot`, `applySnapshot`, `undo`, `redo`, `updateHistoryButtons` |
| **Persistence** | `src/persistence/storage.ts` | `saveStateToStorage`, `loadStateFromStorage` |
| **Persistence** | `src/persistence/json-io.ts` | `exportToJSON`, `importFromJSON` |
| **Exporters** | `src/exporters/*.ts` | `triggerBlobDownload`, `getSafeVersionTag`, `exportToSVG`, `exportToPNG`, `exportToPDF` |
| **UI** | `src/ui/inspector.ts` | `populateParentSelect`, `collectEligible`, `updateReorderControls`, `selectNode`, `requestDeleteSelectedNode`, `requestResetDefaultData` |
| **UI** | `src/ui/meta-modal.ts` | `renderMetaInfo`, `updateModalLogoPreview`, `renderModalVersions`, `openMetaModal`, `closeModal`, `addVersionRow`, `saveMetaModal`, `handleLogoFileChange` |
| **UI** | `src/ui/confirm-modal.ts` | `showConfirmModal` |
| **UI** | `src/ui/drag-drop.ts` | `setupSvgInteractions`, `finishDrag` |
| **UI** | `src/ui/zoom-controls.ts` | `changeZoom`, `fitZoom`, `applyZoom` |
| **UI** | `src/ui/toast.ts` & `main.ts` | `showToast`, `bindEvents` |

---

## 6. Contratos de Datos (Interfaces TypeScript)

```typescript
export type NodeStyle = 'primary' | 'highlight' | 'soft';
export type RelationType = 'line' | 'staff';

export interface OrgNode {
  id: string;
  title: string;
  style: NodeStyle;
  type: RelationType;
  children: OrgNode[];
}

export interface VersionEntry {
  ver: string;
  desc: string;
  resp: string;
  date: string;
}

export interface DocumentMeta {
  logo: string;
  logoImage: string;
  version: string;
  date: string;
  preparedBy: string;
  preparedRole: string;
  reviewedBy: string;
  reviewedRole: string;
  approvedBy: string;
  approvedRole: string;
  versions: VersionEntry[];
}

export interface PositionedNode extends OrgNode {
  x: number;
  y: number;
  leftExtent: number;
  rightExtent: number;
  subtreeWidth: number;
  parentRelX: number;
  verticalSpan: number;
  lineChildren: PositionedNode[];
  staffChildren: PositionedNode[];
}

export interface OrgChartDocument {
  schemaVersion: 1;
  orgTree: OrgNode;
  docMeta: DocumentMeta;
}

export interface CompanyTheme {
  primaryColor: string;
  highlightColor: string;
  softColor: string;
}

export interface OrgChartEntry {
  chartId: string;
  name: string;
  updatedAt: string;
  orgTree: OrgNode;
  docMeta: DocumentMeta;
}

export interface CompanyProfile {
  companyId: string;
  name: string;
  taxId?: string;
  defaultLogoText: string;
  defaultLogoImage?: string;
  theme: CompanyTheme;
  charts: OrgChartEntry[];
}

export interface MultiCompanyWorkspace {
  schemaVersion: 2;
  activeCompanyId: string;
  activeChartId: string;
  companies: CompanyProfile[];
}
```

---

## 6.1 Soporte Multi-Empresa y Empaquetado Autoejecutable

- **Aislamiento Multi-Empresa:** Selector rápido en la barra superior (`src/ui/company-switcher.ts`) y gestión CRUD (`src/domain/company-ops.ts`). Cada empresa almacena su razón social, ID fiscal, logo por defecto, paleta SGC (`CompanyTheme`) y catálogo independiente de organigramas.
- **IndexedDB (`idb`) con migración automática v1 -> v2:** Reemplaza el límite de ~5 MB de `localStorage` para soportar logos de múltiples empresas y respaldos portables `.sgc-workspace.json`.
- **Autoejecutables (Cero Instalación):**
  1. `vite-plugin-singlefile`: genera `dist/organigrama-sgc.html` 100% offline ejecutable con doble clic (`file://`).
  2. **Tauri v2 + `plugin-fs`:** compila un binario nativo ligero (`.exe` / `.app` / `.AppImage`, ~6–12 MB) con respaldo automático en carpeta local o USB y CSP configurada para scripts/estilos embebidos.

---

## 7. Hoja de Ruta Detallada en 6 Hitos

### Hito 1 — Scaffolding Vite, TypeScript Estricto y Tailwind Offline
- **Acciones:** Inicializar `package.json`, configurar `vite.config.ts`, `tsconfig.json` (`strict: true`, `noUncheckedIndexedAccess: true`), instalar `tailwindcss`, `@fontsource/inter`, `vitest`, `@vitest/coverage-v8` y `eslint`.
- **Comandos base:**
  ```bash
  npm create vite@latest . -- --template vanilla-ts
  npm install @fontsource/inter
  npm install -D tailwindcss postcss autoprefixer vitest @vitest/coverage-v8 eslint
  ```
- **Criterio de aceptación:** `npm run build` genera el bundle sin llamadas a CDNs externos.

### Hito 2 — Extracción del Dominio y Validación en Fronteras (`src/domain/`)
- **Acciones:** Migrar tipos, datos por defecto, operaciones del árbol y validadores (`normalizeTree`, `normalizeMeta`) eliminando mutaciones implícitas.
- **Criterio de aceptación:** Tests unitarios en `tests/domain/` verifican rechazo de ciclos, restricción de hijos en nodos `staff` y retrocompatibilidad con claves legadas.

### Hito 3 — Motor de Layout SVG Puro (`src/layout/`)
- **Acciones:** Extraer constantes geométricas, cálculo de métricas (`computeSubtreeMetrics`, `assignCoordinates`), ajuste de texto y generador de SVG como funciones puras retornando strings/estructuras inmutables.
- **Criterio de aceptación:** Suite `tests/layout/metrics.test.ts` verifica 0 solapamientos y 0 intersecciones `busY` con cajas `staff` en árboles de estrés de hasta 5 niveles.

### Hito 4 — Estado, Undo/Redo y Persistencia (`src/state/`, `src/persistence/`)
- **Acciones:** Encapsular la pila de historial (`MAX_UNDO_HISTORY = 40`), el adaptador de `localStorage` con manejo explícito de cuota y la serialización JSON.
- **Criterio de aceptación:** Tests en `tests/state/history.test.ts` validan `undo`/`redo`, límite de pila y restauración tras JSON corrupto.

### Hito 5 — Exportadores y Capa UI (`src/exporters/`, `src/ui/`)
- **Acciones:** Implementar controladores UI desacoplados (`inspector.ts`, `meta-modal.ts`, `confirm-modal.ts`, `drag-drop.ts`, `zoom-controls.ts`) y exportadores `SVG`, `PNG` (Canvas `2x`) y `PDF` (`@media print`).
- **Criterio de aceptación:** Paridad funcional completa respecto a `editor_de_organigrama_sgc.html` comprobada en navegador.

### Hito 6 — CI/CD en GitHub Actions y Build Portable Opcional
- **Acciones:** Crear `.github/workflows/ci.yml` ejecutando `tsc --noEmit`, `eslint`, `vitest run --coverage` y `vite build`. Configurar script opcional `npm run build:singlefile` con `vite-plugin-singlefile`.
- **Criterio de aceptación:** Pipeline en verde en rama `main` con cobertura global `>= 85%`.

### Hito 7 — Soporte Multi-Empresa (IndexedDB) y Binario Autoejecutable (Tauri v2)
- **Acciones:** Implementar `CompanyProfile`, `src/ui/company-switcher.ts`, persistencia offline en `IndexedDB` (`idb`) con migración v1 -> v2 y empaquetado autoejecutable en **Tauri v2** con `plugin-fs`.
- **Criterio de aceptación:** Cambio instantáneo entre empresas sin fuga de logos/datos y ejecución autoejecutable verificada sin Node.js instalado.

---

## 8. Estrategia de Pruebas y Cobertura Mínima (>= 85%)

| Módulo | Tipo de Prueba | Casos Críticos | Cobertura Objetivo |
| :--- | :--- | :--- | :--- |
| `src/domain/validators.ts` | Unitaria | JSON inválido, IDs duplicados, `staff` con hijos, claves legadas | `>= 95%` |
| `src/domain/tree-ops.ts` | Unitaria | Prevención de ciclos, reordenamiento por tipo, eliminación de ramas | `>= 90%` |
| `src/layout/metrics.ts` | Unitaria / Geométrica | 0 solapamientos AABB, `busY` libre de cruces *staff*, `viewBox` válido | `>= 95%` |
| `src/layout/text-fit.ts` | Unitaria | Títulos cortos, palabras ultralaragas, límite de 4 líneas y `fontSize` | `>= 90%` |
| `src/state/history.ts` | Unitaria | Undo/Redo secuencial, limpieza de `redoStack`, tope de 40 pasos | `>= 90%` |
| `src/exporters/` & `src/ui/` | Integración / DOM (`jsdom`) | Generación XML SVG sin `.selection-ring`, validación de archivo logo | `>= 75%` |

---

## 9. Riesgos, Mitigaciones y Definition of Done (DoD)

### Riesgos y Mitigaciones
- **Pérdida de portabilidad `file://`:** Mitigado agregando un perfil `build:singlefile` con `vite-plugin-singlefile` para distribuir un único HTML compilado cuando no haya servidor web.
- **Diferencias visuales al reemplazar Tailwind CDN:** Mitigado fijando la configuración de colores/fuentes en `tailwind.config.ts` y comparando capturas A4 antes y después de migrar.
- **Regresiones en Drag & Drop SVG:** Mitigado aislando `reparentNode` en `src/domain/tree-ops.ts` con pruebas unitarias previas a conectar eventos `pointer`.
- **Cuota de almacenamiento en múltiples empresas:** Mitigado migrando de `localStorage` a `IndexedDB (idb)` y respaldos en disco vía `Tauri plugin-fs`.
- **Bloqueo CSP en Tauri v2 con `singlefile`:** Mitigado configurando `tauri.conf.json` para scripts/estilos inline embebidos sin orígenes externos.

### Definition of Done (DoD)
- [ ] Cero dependencias de red externas en producción (Tailwind y fuentes empaquetadas localmente).
- [ ] `tsc --noEmit` y `eslint` finalizan con `0` errores y `0` advertencias.
- [ ] Cobertura de pruebas `>= 85%` en `npm run test:coverage`.
- [ ] Complejidad cognitiva `<= 12` por función y duplicación `< 3%`.
- [ ] Exportación a PDF A4 horizontal, SVG, PNG y JSON verificada sin regresiones visuales.
- [ ] Soporte Multi-Empresa aislado y empaquetado autoejecutable (`singlefile` + `Tauri v2`) validados.
