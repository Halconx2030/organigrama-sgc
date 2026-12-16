# Rendimiento y benchmarks (Fase 4 · E-01)

Informe de referencia para detectar regresiones notorias de rendimiento en el
Editor de Organigrama SGC. Los presupuestos se miden sobre el árbol de prueba de
**301 nodos** (1 gerencia general + 15 departamentos × 19 equipos), en hardware
de desarrollo estándar (Windows, Node.js/Chromium modernos, Python 3.12).

## Web-TS

- Prueba: `apps/web-ts/tests/bench/layout-perf.test.ts` (Vitest + jsdom).
- Comando desde `apps/web-ts`: `npx vitest run tests/bench/layout-perf.test.ts`.
- Método: 5 muestras por operación, se compara la **mediana**; `computeLayout`
  (motor geométrico) y `buildOrgChartSvgParts` (generación del SVG completo con
  nodos, líneas y estilos).
- Presupuesto: layout < 100 ms y render SVG < 300 ms.

| Operación | Mediana medida | Presupuesto |
| --- | ---: | ---: |
| `computeLayout` (301 nodos) | 0.6 ms | < 100 ms |
| `buildOrgChartSvgParts` / render SVG | 3.0 ms | < 300 ms |

En una segunda ejecución consecutiva se observaron 0.5 ms (layout) y 2.3 ms
(render). El resultado es dependiente del equipo; el umbral de la prueba se
mantiene holgado (100/300 ms) para CI.

## Python

- Prueba: `apps/python-sgc/tests/bench/test_layout_perf.py`, marcada con
  `@pytest.mark.slow` y excluida por defecto del CI (`-m "not slow"`).
- Comando desde `apps/python-sgc`:
  - `.\.venv\Scripts\pytest.exe tests/bench/test_layout_perf.py -q -m slow --no-cov -s`
  - o `.\.venv\Scripts\pytest.exe tests/bench/test_layout_perf.py -m slow --no-cov -s`
    (el filtro `-m slow` de la línea de comandos prevalece sobre `addopts`).
- Método: árbol sintético de 301 nodos; se mide con `time.perf_counter()` el
  layout puro, la paginación A4 y la generación de PDF con ReportLab.

| Operación | Medida | Notas |
| --- | ---: | --- |
| Layout puro (`compute_layout`, 301 nodos) | 2.7 ms | Medición local |
| Paginación A4 (`paginate_tree`) | 5.4 ms | 79 páginas A4 |
| Exportación PDF multipágina | 152.0 ms | 79 páginas, 246 958 bytes |

La prueba Python imprime los tiempos (`BENCH 301 nodos: layout=...`) para
comparaciones manuales y solo falla ante tiempos anormalmente altos.

## Criterios y mantenimiento

- Si el layout Web supera 100 ms o el render Web supera 300 ms, revisar:
  memoización de métricas por subárbol, reducir trabajo por `requestAnimationFrame`
  a cambios reales y evitar `structuredClone` completo en cada edición.
- Cualquier optimización debe conservar la paridad geométrica y los fixtures
  compartidos (`shared/schemas/golden-trees.json`).
- Los ejecutables portables se reconstruyen con `apps/web-ts/scripts/build_executable.ps1`
  y `apps/python-sgc/scripts/build_executable.ps1`, y se revalidan con
  `apps/python-sgc/scripts/run_real_e2e.py`.
