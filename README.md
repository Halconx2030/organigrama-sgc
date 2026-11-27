# Editor de Organigrama SGC / SGC Org Chart Editor

> **Español** | [English](#english)

## Español

Editor visual interactivo de organigramas corporativos diseñado para documentos del **Sistema de Gestión de Calidad (SGC)** en formato **A4 horizontal (Landscape)**, contenido en un único archivo HTML autocontenido ([editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html)).

### Características principales
- **Documento SGC A4 Horizontal:** Encabezado institucional (logo en texto o imagen, versión, fecha y firmas de Elaborado / Revisado / Aprobado) y tabla de control de cambios al pie de página.
- **Motor de Layout SVG sin solapamientos:** Cálculo asimétrico de subárboles que separa automáticamente ramas hermanas y cargos *Staff* laterales, evitando cruces de líneas sobre tarjetas y ajustando el tamaño de fuente al contenido.
- **Edición interactiva:**
  - Agregar, editar o eliminar cargos de línea y *Staff* lateral.
  - Reordenamiento entre hermanos y reasignación de superior directo (mediante selector o arrastrando y soltando en el mapa SVG).
  - Historial **Deshacer / Rehacer** (`Ctrl+Z` / `Ctrl+Y`, hasta 40 pasos).
- **Persistencia y Respaldo:**
  - Auto-guardado automático en `localStorage`.
  - Importación y exportación de respaldos en formato **JSON**.
- **Exportación:**
  - **PDF** listo para imprimir en A4 horizontal (`@media print`).
  - **SVG** vectorial autónomo y **PNG** de alta resolución (`2x`).

### Uso rápido
1. Descarga o clona este repositorio.
2. Abre [editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html) directamente en cualquier navegador moderno (no requiere servidor).

### Hoja de ruta
- **Fase 2 (Mejora planificada):** Evolución a proyecto modular con Vite, TypeScript, Tailwind CSS compilado offline y pruebas unitarias automatizadas.
  - Ver plan técnico detallado: [docs/PHASE2_MODULAR_ARCHITECTURE_PLAN.md](docs/PHASE2_MODULAR_ARCHITECTURE_PLAN.md)
  - Ver plan visual interactivo (offline): [docs/plan_evolucion_fase2.html](docs/plan_evolucion_fase2.html)

---

<a id="english"></a>

## English

Interactive visual organizational chart editor tailored for **Quality Management System (QMS / SGC)** documents in **A4 Landscape** format, delivered as a single self-contained HTML file ([editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html)).

### Key Features
- **A4 Landscape QMS Document:** Institutional header (text or image logo, version, date, and Prepared / Reviewed / Approved signatures) plus a revision history footer table.
- **Overlap-free SVG Layout Engine:** Asymmetric subtree metric computation that automatically spaces sibling branches and lateral *Staff* roles, preventing connector intersections and adapting font sizes to fit each card.
- **Interactive Editing:**
  - Add, edit, or delete line and lateral *Staff* positions.
  - Reorder siblings and reassign reporting lines via selector or SVG drag-and-drop.
  - **Undo / Redo** history (`Ctrl+Z` / `Ctrl+Y`, up to 40 steps).
- **Persistence & Backup:**
  - Automatic saving to `localStorage`.
  - **JSON** backup export and import with schema validation.
- **Exports:**
  - Print-ready A4 Landscape **PDF** (`@media print`).
  - Standalone vector **SVG** and high-resolution (`2x`) **PNG**.

### Quick Start
1. Download or clone this repository.
2. Open [editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html) directly in any modern browser (no server required).

### Roadmap
- **Phase 2 (Planned enhancement):** Modular architecture with Vite, TypeScript, offline-compiled Tailwind CSS, and automated unit tests.
  - Technical plan (Markdown): [docs/PHASE2_MODULAR_ARCHITECTURE_PLAN.md](docs/PHASE2_MODULAR_ARCHITECTURE_PLAN.md)
  - Interactive visual plan (offline HTML): [docs/plan_evolucion_fase2.html](docs/plan_evolucion_fase2.html)
