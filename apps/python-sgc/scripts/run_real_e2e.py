"""Test E2E real en Microsoft Edge sobre ambas opciones compiladas."""

from __future__ import annotations

import os
import subprocess
import tempfile
import threading
import time
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from playwright.sync_api import Download, Page, sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[3]
ARTIFACT_DIR = Path(os.environ.get("SGC_E2E_ARTIFACTS", tempfile.gettempdir())) / "sgc-e2e"
DEFAULT_WEB_PORT = int(os.environ.get("SGC_E2E_WEB_PORT", "18981"))
DEFAULT_PY_PORT = int(os.environ.get("SGC_E2E_PY_PORT", "18991"))
WEB_HTML = REPO_ROOT / "releases" / "web-ts" / "OrganigramaSGC_Web_Offline.html"
PY_EXE = (
    REPO_ROOT / "releases" / "python-sgc" / "OrganigramaSGC_Python" / "OrganigramaSGC_Python.exe"
)


def _launch_browser(playwright: Any) -> Any:
    """Lanza un navegador disponible (Edge/Chrome/canal SGC_E2E_BROWSER o Chromium)."""
    override = os.environ.get("SGC_E2E_BROWSER", "").strip()
    attempts: list[dict[str, Any]] = []
    if override:
        attempts.append({"channel": override, "headless": True})
    if os.name == "nt":
        attempts.extend(
            [
                {"channel": "msedge", "headless": True},
                {"channel": "chrome", "headless": True},
                {"headless": True},
            ]
        )
    else:
        attempts.extend(
            [
                {"headless": True},
                {"channel": "chromium", "headless": True},
                {"channel": "chrome", "headless": True},
            ]
        )

    errors: list[str] = []
    for kwargs in attempts:
        try:
            return playwright.chromium.launch(**kwargs)
        except Exception as exc:  # pragma: no cover - depende del navegador instalado
            errors.append(f"{kwargs}: {exc}")
    raise RuntimeError(
        "No se encontró navegador para E2E. Instala Chromium con "
        "`python -m playwright install chromium` o define SGC_E2E_BROWSER. "
        f"Intentos: {errors}"
    )


def _audit_visible_buttons(page: Page, app_label: str) -> None:
    """Verifica que todo botón visible tenga dimensiones reales y contraste legible."""
    issues: list[dict[str, Any]] = page.evaluate(
        """() => {
        const problems = [];
        const buttons = Array.from(document.querySelectorAll('button'));
        for (const btn of buttons) {
            const rect = btn.getBoundingClientRect();
            const style = window.getComputedStyle(btn);
            if (style.display === 'none' || style.visibility === 'hidden' ||
                rect.width === 0 || rect.height === 0) {
                continue;
            }
            const text = (btn.innerText || btn.textContent || '').trim();
            if (!text) continue;

            const fg = style.color;
            const bg = style.backgroundColor;
            const borderW = parseFloat(style.borderTopWidth || '0');
            const isTransparentBg = bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent';
            const isWhiteText = fg === 'rgb(255, 255, 255)';
            const isSameColor = fg === bg;

            // Detectar texto blanco sobre fondo transparente o blanco sin fondo oscuro padre
            let parentBg = '';
            let cur = btn.parentElement;
            while (cur) {
                const cs = window.getComputedStyle(cur);
                if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
                    cs.backgroundColor !== 'transparent') {
                    parentBg = cs.backgroundColor;
                    break;
                }
                cur = cur.parentElement;
            }
            const whiteOnLight = isWhiteText && isTransparentBg &&
                (parentBg === 'rgb(255, 255, 255)' || parentBg === 'rgb(241, 245, 249)');
            if (isSameColor || whiteOnLight || rect.width < 12 || rect.height < 12) {
                problems.push({ text, fg, bg, parentBg, borderW, w: rect.width, h: rect.height });
            }
        }
        return problems;
    }"""
    )
    if issues:
        raise AssertionError(f"[{app_label}] Botones con problemas de contraste/tamaño: {issues}")
    print(f"[{app_label}] Auditoría de botones OK (todos visibles y con contraste).")


def _wait_node_count(page: Page, expected: int) -> None:
    """Espera a que el render por requestAnimationFrame actualice el SVG."""
    page.wait_for_function(
        "n => document.querySelectorAll('#orgSvg .node-group').length === n",
        arg=expected,
        timeout=5000,
    )


def _verify_download(download: Download, expected_prefix: bytes, label: str) -> None:
    path = download.path()
    data = Path(path).read_bytes()
    if not data.startswith(expected_prefix):
        raise AssertionError(
            f"[{label}] Firma inválida en {download.suggested_filename}: {data[:16]!r}"
        )
    print(f"[{label}] Descarga OK: {download.suggested_filename} ({len(data)} bytes)")


def _start_web_offline_server(port: int) -> ThreadingHTTPServer:
    class QuietHandler(SimpleHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            if self.path == "/favicon.ico":
                self.send_response(204)
                self.end_headers()
                return
            super().do_GET()

        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            return

    handler = partial(QuietHandler, directory=str(WEB_HTML.parent))
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def test_web_ts_e2e(page: Page) -> None:
    """Prueba E2E completa de Opción 1 (Web TS Offline) en Edge."""
    port = DEFAULT_WEB_PORT
    server = _start_web_offline_server(port)
    console_errors: list[str] = []
    external_reqs: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda err: console_errors.append(str(err)))
    page.on(
        "request",
        lambda r: external_reqs.append(r.url)
        if not r.url.startswith(("http://127.0.0.1", "data:", "blob:"))
        else None,
    )

    try:
        page.goto(f"http://127.0.0.1:{port}/{WEB_HTML.name}", wait_until="networkidle")
        page.wait_for_selector("#orgSvg .node-group")
        _audit_visible_buttons(page, "Web-TS")

        # 1. Seleccionar nodo SVG y editar título
        page.click('#orgSvg [data-node-id="jefa-cuentas"]')
        page.wait_for_function(
            "() => document.querySelector('#inputTitle')?.value === 'JEFA DE CUENTAS'"
        )
        page.fill("#inputTitle", "GERENTA COMERCIAL")
        page.wait_for_function(
            "() => (document.querySelector('#orgSvg')?.textContent || '')"
            ".includes('GERENTA COMERCIAL')"
        )

        # 2. Agregar subordinado y staff
        before_count = page.locator("#orgSvg .node-group").count()
        page.click("#btnAddLine")
        _wait_node_count(page, before_count + 1)
        page.click('#orgSvg [data-node-id="jefa-cuentas"]')
        page.click("#btnAddStaff")
        _wait_node_count(page, before_count + 2)

        # 3. Eliminar último agregado con modal de confirmación
        page.click("#btnDeleteNode")
        page.click("#btnConfirmOk")
        _wait_node_count(page, before_count + 1)

        # 4. Undo / Redo y Zoom
        page.click("#btnUndo")
        _wait_node_count(page, before_count + 2)
        page.click("#btnRedo")
        _wait_node_count(page, before_count + 1)
        for zoom_action in ("#btnZoomOut", "#btnZoomIn", "#btnZoomFit"):
            page.click("#menuVerBtn")
            page.click(zoom_action)

        # 5. Modal SGC
        page.click("#btnOpenMeta")
        page.click("#btnAddVersionRow")
        page.fill("#metaLogo", "Corporación Web E2E")
        page.click("#btnSaveMeta")
        page.wait_for_function(
            "() => document.querySelector('#docLogo')?.textContent === 'Corporación Web E2E'"
        )

        # 6. Multi-Empresa + Renombrar y Eliminar organigrama
        page.click("#btnManageCompanies")
        page.fill("#newCompanyName", "Empresa E2E Web")
        page.click("#btnCreateCompany")
        page.click("#btnCloseCompany")
        page.click("#btnNewChart")
        page.wait_for_selector("#modal-new-chart:not(.hidden)")
        page.click("#btnCreateNewChart")
        page.wait_for_function(
            "() => document.querySelectorAll('#selectChart option').length === 2"
        )

        page.click("#btnRenameChart")
        page.fill("#renameChartInput", "Organigrama Planta Sur")
        page.click("#btnSaveRenameChart")
        page.wait_for_function(
            "() => (document.querySelector('#selectChart')?.textContent || '')"
            ".includes('Organigrama Planta Sur')"
        )

        page.click("#btnDeleteChart")
        page.click("#btnConfirmOk")
        page.wait_for_function(
            "() => document.querySelectorAll('#selectChart option').length === 1"
        )
        assert page.is_disabled("#btnDeleteChart")

        # 7. Descargas reales (JSON, Multi, SVG, PNG) desde los menús accesibles
        for menu_trigger, action_id, prefix, tag in (
            ("#menuArchivoBtn", "#btnExportJson", b"{", "Web-TS JSON"),
            ("#menuArchivoBtn", "#btnExportWorkspace", b"{", "Web-TS Multi"),
            ("#menuExportarBtn", "#btnExportSvg", b"<?xml", "Web-TS SVG"),
            ("#menuExportarBtn", "#btnExportPng", b"\x89PNG", "Web-TS PNG"),
        ):
            page.click(menu_trigger)
            with page.expect_download() as dl:
                page.click(action_id)
            _verify_download(dl.value, prefix, tag)

        if external_reqs:
            raise AssertionError(f"[Web-TS] Peticiones externas detectadas: {external_reqs}")
        if console_errors:
            raise AssertionError(f"[Web-TS] Errores en consola: {console_errors}")

        page.screenshot(path=str(ARTIFACT_DIR / "e2e_web_ts.png"), full_page=False)
        print("[Web-TS] E2E COMPLETO OK.")
    finally:
        server.shutdown()


def test_python_exe_e2e(page: Page) -> None:
    """Prueba E2E completa de Opción 2 (OrganigramaSGC_Python.exe real) en Edge."""
    port = DEFAULT_PY_PORT
    with tempfile.TemporaryDirectory() as tmp_dir:
        db_path = Path(tmp_dir) / "e2e_test.db"
        env = os.environ.copy()
        env["SGC_DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
        proc = subprocess.Popen(
            [str(PY_EXE), "--mode", "web", "--no-browser", "--port", str(port)],
            cwd=str(PY_EXE.parent),
            env=env,
        )
        console_errors: list[str] = []
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda err: console_errors.append(str(err)))

        try:
            url = f"http://127.0.0.1:{port}/"
            ready = False
            for _ in range(40):
                try:
                    with urllib.request.urlopen(url, timeout=1) as resp:
                        if resp.status == 200:
                            ready = True
                            break
                except Exception:
                    time.sleep(0.3)
            if not ready:
                raise RuntimeError("OrganigramaSGC_Python.exe no respondió HTTP 200 a tiempo")

            page.goto(url, wait_until="networkidle")
            page.wait_for_selector("#orgSvg .node-group", timeout=15000)
            time.sleep(0.8)
            _audit_visible_buttons(page, "Python-Exe")

            # 1. Verificar contenido inicial A4
            assert "SISTEMA DE GESTIÓN DE CALIDAD" in page.inner_text("#a4Sheet")
            assert "GERENTE GENERAL" in (page.locator("#orgSvg").text_content() or "")

            # 2. Clic directo en tarjeta SVG y edición en inspector
            page.click('#orgSvg [data-node-id="jefa-cuentas"]')
            time.sleep(0.4)
            title_area = page.locator("textarea").first
            assert title_area.input_value() == "JEFA DE CUENTAS"
            title_area.fill("GERENTA COMERCIAL")
            page.get_by_role("button", name="Aplicar Cambios").click()
            time.sleep(0.4)
            assert "GERENTA COMERCIAL" in (page.locator("#orgSvg").text_content() or "")

            # 3. Agregar subordinado y staff
            before_count = page.locator("#orgSvg .node-group").count()
            page.get_by_role("button", name="+ Nueva Área / Subordinado").click()
            time.sleep(0.4)
            assert page.locator("#orgSvg .node-group").count() == before_count + 1

            # 4. Eliminar con diálogo de confirmación
            page.get_by_role("button", name="Eliminar Cargo y Rama").click()
            time.sleep(0.2)
            page.get_by_role("button", name="Confirmar").click()
            time.sleep(0.4)
            assert page.locator("#orgSvg .node-group").count() == before_count

            # 5. Deshacer / Rehacer y Zoom
            page.get_by_role("button", name="Deshacer").click()
            time.sleep(0.3)
            assert page.locator("#orgSvg .node-group").count() == before_count + 1
            page.get_by_role("button", name="Rehacer").click()
            time.sleep(0.3)
            assert page.locator("#orgSvg .node-group").count() == before_count
            page.get_by_role("button", name="Menú Ver", exact=True).click()
            time.sleep(0.3)
            page.get_by_role("button", name="Ajustar", exact=True).click()

            # 6. Modal Datos SGC
            page.get_by_role("button", name="Menú Archivo", exact=True).click()
            time.sleep(0.3)
            page.get_by_role("button", name="Datos SGC", exact=True).click()
            time.sleep(0.3)
            page.get_by_role("button", name="+ Agregar Registro").click()
            time.sleep(0.2)
            page.get_by_role("button", name="Guardar", exact=True).click()
            time.sleep(0.4)

            # 7. Modal Empresas (crear empresa) + Crear, Renombrar y Borrar organigrama
            page.get_by_role("button", name="Empresas").click()
            time.sleep(0.3)
            page.get_by_label("Razón Social").fill("Empresa E2E Python")
            page.get_by_role("button", name="+ Crear y Activar Empresa").click()
            time.sleep(0.5)

            page.get_by_role("button", name="Nuevo organigrama", exact=True).click()
            time.sleep(0.4)
            page.get_by_role("button", name="Crear organigrama", exact=True).click()
            time.sleep(0.4)
            page.get_by_role("button", name="Renombrar organigrama", exact=True).click()
            time.sleep(0.3)
            page.get_by_label("Nombre del Organigrama").fill("Organigrama Planta Sur")
            page.get_by_role("button", name="Guardar Nombre", exact=True).click()
            time.sleep(0.4)
            page.get_by_role("button", name="Borrar organigrama", exact=True).click()
            time.sleep(0.2)
            page.get_by_role("button", name="Confirmar", exact=True).click()
            time.sleep(0.4)
            assert page.get_by_role("button", name="Borrar organigrama", exact=True).is_disabled()

            # 8. Descargas reales (SVG, PNG, Excel, PDF, JSON, Multi) desde menús
            for menu_label, btn_name, prefix, tag in [
                ("Menú Exportar", "SVG", b"<?xml", "Py-Exe SVG"),
                ("Menú Exportar", "PNG", b"\x89PNG", "Py-Exe PNG"),
                ("Menú Exportar", "Excel", b"PK", "Py-Exe Excel"),
                (None, "Exportar PDF", b"%PDF-", "Py-Exe PDF"),
                ("Menú Archivo", "Guardar JSON", b"{", "Py-Exe JSON"),
                ("Menú Archivo", "Respaldo Multi", b"{", "Py-Exe Multi"),
            ]:
                if menu_label is not None:
                    page.get_by_role("button", name=menu_label, exact=True).click()
                    time.sleep(0.3)
                with page.expect_download() as dl:
                    if menu_label is None:
                        page.locator("button:visible").filter(has_text="Exportar PDF").first.click()
                    else:
                        menu_name = menu_label.removeprefix("Menú ")
                        page.get_by_role("menu", name=menu_name).get_by_role(
                            "button", name=btn_name, exact=True
                        ).click()
                _verify_download(dl.value, prefix, tag)

            if console_errors:
                raise AssertionError(f"[Python-Exe] Errores en consola: {console_errors}")

            page.screenshot(path=str(ARTIFACT_DIR / "e2e_python_sgc.png"), full_page=False)
            print("[Python-Exe] E2E COMPLETO OK.")
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


def main() -> None:
    """Ejecuta la suite E2E real sobre el navegador disponible."""
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Artefactos E2E en: {ARTIFACT_DIR}")
    with sync_playwright() as p:
        browser = _launch_browser(p)
        context = browser.new_context(
            viewport={"width": 1440, "height": 900}, accept_downloads=True
        )
        page = context.new_page()
        try:
            test_web_ts_e2e(page)
            page2 = context.new_page()
            test_python_exe_e2e(page2)
        finally:
            browser.close()
    print("ALL_E2E_PASSED")


if __name__ == "__main__":
    main()
