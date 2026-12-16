# Empaquetado autoejecutable portable para Windows (NiceGUI + pywebview + FastAPI + SQLite)
$ErrorActionPreference = "Stop"

$PyDir = Split-Path -Parent $PSScriptRoot
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PyDir)
$ReleaseRoot = Join-Path $RepoRoot "releases"
$PyReleaseDir = Join-Path $ReleaseRoot "python-sgc"

if (-not (Test-Path "$PyDir\.venv\Scripts\python.exe")) {
    Write-Error "No se encontró .venv en $PyDir\.venv"
    exit 1
}

Push-Location $PyDir
try {
    .\.venv\Scripts\pip.exe install pyinstaller pywebview
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    $NiceGuiDir = & .\.venv\Scripts\python.exe -c "import nicegui, pathlib; print(pathlib.Path(nicegui.__file__).parent)"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    New-Item -ItemType Directory -Force -Path $PyReleaseDir | Out-Null

    .\.venv\Scripts\pyinstaller.exe --noconfirm --clean --onedir --windowed `
        --name "OrganigramaSGC_Python" `
        --add-data "$NiceGuiDir;nicegui" `
        --add-data "alembic;alembic" `
        --add-data "$RepoRoot\shared\templates;shared\templates" `
        --add-data "alembic.ini;." `
        --hidden-import "uvicorn.logging" `
        --hidden-import "uvicorn.loops.auto" `
        --hidden-import "uvicorn.protocols.http.auto" `
        --hidden-import "uvicorn.protocols.websockets.auto" `
        --hidden-import "uvicorn.lifespan.on" `
        --distpath "$PyReleaseDir" `
        launcher.py
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    # Crear accesos directos de doble clic directamente en releases\
    $WshShell = New-Object -ComObject WScript.Shell

    $PyExe = Join-Path $PyReleaseDir "OrganigramaSGC_Python\OrganigramaSGC_Python.exe"
    $PyLnk = $WshShell.CreateShortcut((Join-Path $ReleaseRoot "OrganigramaSGC_Python.lnk"))
    $PyLnk.TargetPath = $PyExe
    $PyLnk.WorkingDirectory = Split-Path -Parent $PyExe
    $PyLnk.Description = "Editor de Organigrama SGC (Python)"
    $PyLnk.Save()

    $WebExe = Join-Path $ReleaseRoot "web-ts\OrganigramaSGC_Web.exe"
    if (Test-Path $WebExe) {
        $WebLnk = $WshShell.CreateShortcut((Join-Path $ReleaseRoot "OrganigramaSGC_Web.lnk"))
        $WebLnk.TargetPath = $WebExe
        $WebLnk.WorkingDirectory = Split-Path -Parent $WebExe
        $WebLnk.Description = "Editor de Organigrama SGC (Web Offline)"
        $WebLnk.Save()
    }

    Write-Host "Ejecutable Python generado en: $PyExe"
}
finally {
    Pop-Location
}
