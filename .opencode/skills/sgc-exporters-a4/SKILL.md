---
name: SGC Exporters A4
description: Conventions and parity rules for SGC org chart exports and imports. Use when touching PDF (A4 landscape multipage), PNG, SVG, Excel (.xlsx) or CSV exporters/importers, A4 pagination, manual positions in exports, or download/upload limits in either the Web TypeScript or Python stack.
---

# SGC Exporters A4

Reglas para exportadores/importadores y paginación A4 del Editor de Organigrama SGC. Cualquier cambio debe reflejarse en **ambos stacks** con pruebas de paridad.

## Archivos clave

- **Web TS** (`apps/web-ts/src/exporters/`): `pdf-exporter.ts` (PDF A4 local), `png-exporter.ts`, `svg-exporter.ts`, `xlsx-exporter.ts`, `csv-exporter.ts`, `chart-table.ts`, `download.ts`. Vista previa A4 en `src/ui/a4-sheet-renderer.ts`. Paginación en `src/layout/pagination.ts`.
- **Python** (`apps/python-sgc/src/sgc_orgchart/exporters/`): `pdf_exporter.py` (ReportLab), `png_exporter.py` (Pillow), `svg_exporter.py`, `excel_exporter.py` (openpyxl). Paginación en `src/sgc_orgchart/layout/pagination.py`.
- **Fixtures compartidos**: `shared/schemas/golden-trees.json` (incluye `largeTree41` para multipágina) y el esquema `sgc-workspace.schema.json`.
- **Pruebas**: `apps/web-ts/tests/exporters/` y `apps/python-sgc/tests/exporters/` (más `tests/layout/test_pagination.py`, `tests/layout/test_manual_positions.py`).

## Reglas de formato

1. **PDF**: A4 horizontal (landscape). En Web se genera localmente (cabecera, firmas, árbol vectorial); **nunca** uses `window.print()`. En Python usa ReportLab vectorial con familia Unicode del sistema (Arial/DejaVu) y reserva Helvetica; recorta textos largos con elipsis midiendo el ancho real.
2. **Multipágina**: paginación determinista por subárboles con «Página X de N», pie de continuación y escalado automático por página. Misma lógica y constantes en TS y Python; amplía `largeTree41` o fixtures si cambias el algoritmo.
3. **PNG**: un organigrama por archivo; render 2× con límite de dimensiones/memoria para evitar fallos. En Python, Pillow rasteriza respetando el fallback de conectores Bézier.
4. **SVG**: un organigrama por archivo, limpio y sin recursos externos.
5. **Excel `.xlsx` / CSV**: cabeceras de Cargos y metadatos SGC; columnas de titular, dotación y vacantes cuando aplique. La importación Excel en Python debe seguir aceptando libros antiguos de 6 columnas (retrocompatible). En Web el empaquetado/desempaquetado `.xlsx` usa `fflate`.
6. **Posiciones manuales**: `OrgNode.position: {x, y}` (opcional, schema v2) debe respetarse en SVG/PDF/PNG y en la paginación/conectores Bézier de ambos stacks (incluido el fallback Pillow). «Restablecer posiciones» vuelve al auto-layout.
7. **Colapso de ramas**: las exportaciones siempre incluyen el árbol completo; el estado `collapsedNodeIds`/paginación de vista no afecta a los archivos exportados.
8. **Campos nuevos**: cualquier campo visible en tarjetas SVG debe aparecer en PDF, PNG, SVG y Excel/CSV de ambos stacks.

## Límites y seguridad de carga

- 16 MB por cuerpo HTTP, 10 MB por archivo Excel, 5 MB por archivo JSON en la UI.
- Valida extensión y estructura del paquete `.xlsx` (protección zip-bomb); rechaza entradas inválidas con mensajes claros en español.
- Los exports no deben hacer ninguna petición de red (100 % offline) ni depender de fuentes/recursos remotos.

## Proceso de cambio

1. Modifica primero la lógica pura/geometry (layout/pagination/chart-table) y luego los exportadores de cada stack.
2. Añade pruebas de paridad y casos borde en ambos stacks (texto vacío/largo, vacantes, posiciones manuales, árbol grande multipágina, libro Excel de 6 columnas).
3. Verifica límites de memoria/tamaño y que el PDF tenga número de páginas correcto.
4. Ejecuta gates completos (`sgc-dual-stack-parity`) y registra el cambio en `CHANGELOG.md` (`[Unreleased]`).
