# Editor de Organigrama SGC / SGC Org Chart Editor

> **Español** | [English](#english)

## Español

Editor visual interactivo de organigramas corporativos diseñado para documentos del **Sistema de Gestión de Calidad (SGC)** en formato **A4 horizontal (Landscape)**, disponible ahora en **dos implementaciones modulares paralelas** (ambas **100% offline** y con soporte **Multi-Empresa**) además del prototipo original de referencia ([editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html)).

### Estructura del Monorepo
- [editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html) — Prototipo monolítico original (referencia).
- [shared/schemas/](shared/schemas/) — Contrato compartido JSON Schema `schemaVersion: 2` ([sgc-workspace.schema.json](shared/schemas/sgc-workspace.schema.json)) y fixtures de paridad ([golden-trees.json](shared/schemas/golden-trees.json)).
- [apps/web-ts/](apps/web-ts/) — **Opción 1 (Web TypeScript):** Vite + TypeScript estricto + Tailwind CSS v4 + `@fontsource/inter` offline + `IndexedDB` + build `singlefile`.
- [apps/python-sgc/](apps/python-sgc/) — **Opción 2 (Python Moderno):** Arquitectura Limpia con FastAPI (OpenAPI 3.1 congelado), NiceGUI, SQLAlchemy + Alembic, ReportLab PDF A4 vectorial, Pillow/resvg PNG y Excel `.xlsx` (`openpyxl`).

### Ejecutables de Doble Clic (`releases/`)

Ambas opciones se pueden compilar como aplicaciones de escritorio listas para abrir con **doble clic** (sin consola ni instalación previa):

- **Opción 1 (Web Offline):** [releases/OrganigramaSGC_Web.lnk](releases/OrganigramaSGC_Web.lnk) -> [releases/web-ts/OrganigramaSGC_Web.exe](releases/web-ts/OrganigramaSGC_Web.exe) (abre ventana dedicada sin barra de direcciones y guarda datos en `data/web_profile`).
- **Opción 2 (Python Escritorio):** [releases/OrganigramaSGC_Python.lnk](releases/OrganigramaSGC_Python.lnk) -> [releases/python-sgc/OrganigramaSGC_Python/OrganigramaSGC_Python.exe](releases/python-sgc/OrganigramaSGC_Python/OrganigramaSGC_Python.exe) (ventana nativa `NiceGUI + pywebview` con base SQLite portable en `data/sgc_orgcharts.db`).

Para recompilar ambos ejecutables:
```powershell
powershell -ExecutionPolicy Bypass -File apps/web-ts/scripts/build_executable.ps1
powershell -ExecutionPolicy Bypass -File apps/python-sgc/scripts/build_executable.ps1
```

### Ejecución Rápida (Desarrollo)

#### Opción 1: Web TypeScript (`apps/web-ts`)
```powershell
cd apps/web-ts
npm install
npm run dev              # Servidor local de desarrollo
npm run build:singlefile # Genera dist-singlefile/index.html 100% offline (doble clic)
npm run test:coverage    # Pruebas Vitest con cobertura >= 85%
```

#### Opción 2: Python Moderno (`apps/python-sgc`)
```powershell
cd apps/python-sgc
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".[dev]"
.\.venv\Scripts\python.exe -m sgc_orgchart.ui.main --mode web
.\.venv\Scripts\pytest.exe --cov=sgc_orgchart --cov-fail-under=85
```

---

<a id="english"></a>

## English

Interactive visual organizational chart editor tailored for **Quality Management System (QMS / SGC)** documents in **A4 Landscape** format, now available as **two parallel modular implementations** (both **100% offline** with **Multi-Company** support) alongside the original reference prototype ([editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html)).

### Monorepo Structure
- [editor_de_organigrama_sgc.html](editor_de_organigrama_sgc.html) — Original monolithic prototype (reference).
- [shared/schemas/](shared/schemas/) — Shared `schemaVersion: 2` JSON Schema ([sgc-workspace.schema.json](shared/schemas/sgc-workspace.schema.json)) and parity fixtures ([golden-trees.json](shared/schemas/golden-trees.json)).
- [apps/web-ts/](apps/web-ts/) — **Option 1 (Web TypeScript):** Vite + strict TypeScript + Tailwind CSS v4 + offline `@fontsource/inter` + `IndexedDB` + `singlefile` build.
- [apps/python-sgc/](apps/python-sgc/) — **Option 2 (Modern Python):** Clean Architecture with FastAPI (frozen OpenAPI 3.1), NiceGUI, SQLAlchemy + Alembic, vector ReportLab A4 PDF, Pillow/resvg PNG, and `.xlsx` Excel (`openpyxl`).

### Quick Start

#### Option 1: Web TypeScript (`apps/web-ts`)
```powershell
cd apps/web-ts
npm install
npm run dev
npm run build:singlefile
npm run test:coverage
```

#### Option 2: Modern Python (`apps/python-sgc`)
```powershell
cd apps/python-sgc
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".[dev]"
.\.venv\Scripts\python.exe -m sgc_orgchart.ui.main --mode web
.\.venv\Scripts\pytest.exe --cov=sgc_orgchart --cov-fail-under=85
```
