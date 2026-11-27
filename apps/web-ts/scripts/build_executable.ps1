# Compila el ejecutable nativo OrganigramaSGC_Web.exe sin dependencias externas
$ErrorActionPreference = "Stop"

$WebDir = Split-Path -Parent $PSScriptRoot
$RepoRoot = Split-Path -Parent (Split-Path -Parent $WebDir)
$ReleaseDir = Join-Path $RepoRoot "releases\web-ts"
$OutExe = Join-Path $ReleaseDir "OrganigramaSGC_Web.exe"
$OutHtml = Join-Path $ReleaseDir "OrganigramaSGC_Web_Offline.html"
$CscExe = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"

if (-not (Test-Path $CscExe)) {
    Write-Error "No se encontró csc.exe en $CscExe"
    exit 1
}

Push-Location $WebDir
try {
    npm run build:singlefile
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
    Copy-Item "dist-singlefile\index.html" $OutHtml -Force

    & $CscExe /nologo /target:winexe /optimize+ `
        /out:"$OutExe" `
        /resource:"dist-singlefile\index.html,index.html" `
        "launcher\WebLauncher.cs"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "Ejecutable Web generado en: $OutExe"
}
finally {
    Pop-Location
}
