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
ARTIFACT_DIR = Path(
    r"C:\Users\victor\.gemini\antigravity\brain\b4af7c1e-2829-4e29-85d7-9686b69b2e52"
)
WEB_HTML = REPO_ROOT / "releases" / "web-ts" / "OrganigramaSGC_Web_Offline.html"
PY_EXE = REPO_ROOT / "releases" / "python-sgc" / "OrganigramaSGC_Python" / "OrganigramaSGC_Python.exe"


def _audit_visible_buttons(page: Page, app_label: str) -> None:
    """Verifica que todo botón visible tenga dimensiones reales y contraste legible."""
    issues: list[dict[str, Any]] = page.evaluate(
        """() => {
        const problems = [];
        const buttons = Array.from(document.querySelectorAll('button'));
        for (const btn of buttons) {
            const rect = btn.getBoundingClientRect();
            const style = window.getComputedStyle(btn);
            if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) {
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
                if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
                    parentBg = cs.backgroundColor;
                    break;
                }
                cur = cur.parentElement;
            }
            const whiteOnLight = isWhiteText && isTransparentBg && (parentBg === 'rgb(255, 255, 255)' || parentBg === 'rgb(241, 245, 249)');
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


def _verify_download(download: Download, expected_prefix: bytes, label: str) -> None:
    path = download.path()
    data = Path(path).read_bytes()
    if not data.startswith(expected_prefix):
        raise AssertionError(f"[{label}] Firma inválida en {download.suggested_filename}: {data[:16]!r}")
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
    port = 18981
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
        assert page.input_value("#inputTitle") == "JEFA DE CUENTAS"
        page.fill("#inputTitle", "GERENTA COMERCIAL")
        assert "GERENTA COMERCIAL" in (page.locator("#orgSvg").text_content() or "")

        # 2. Agregar subordinado y staff
        before_count = page.locator("#orgSvg .node-group").count()
        page.click("#btnAddLine")
        assert page.locator("#orgSvg .node-group").count() == before_count + 1
        page.click('#orgSvg [data-node-id="jefa-cuentas"]')
        page.click("#btnAddStaff")
        assert page.locator("#orgSvg .node-group").count() == before_count + 2

        # 3. Eliminar último agregado con modal de confirmación
        page.click("#btnDeleteNode")
        page.click("#btnConfirmOk")
        assert page.locator("#orgSvg .node-group").count() == before_count + 1

        # 4. Undo / Redo y Zoom
        page.click("#btnUndo")
        assert page.locator("#orgSvg .node-group").count() == before_count + 2
        page.click("#btnRedo")
        assert page.locator("#orgSvg .node-group").count() == before_count + 1
        page.click("#btnZoomOut")
        page.click("#btnZoomIn")
        page.click("#btnZoomFit")

        # 5. Modal SGC
        page.click("#btnOpenMeta")
        page.click("#btnAddVersionRow")
        page.fill("#metaLogo", "Corporación Web E2E")
        page.click("#btnSaveMeta")
        assert page.inner_text("#docLogo") == "Corporación Web E2E"

        # 6. Multi-Empresa + Renombrar y Eliminar organigrama
        page.click("#btnManageCompanies")
        page.fill("#newCompanyName", "Empresa E2E Web")
        page.click("#btnCreateCompany")
        page.click("#btnCloseCompany")
        page.click("#btnNewChart")
        assert page.locator("#selectChart option").count() == 2

        page.click("#btnRenameChart")
        page.fill("#renameChartInput", "Organigrama Planta Sur")
        page.click("#btnSaveRenameChart")
        assert "Organigrama Planta Sur" in (page.locator("#selectChart").text_content() or "")

        page.click("#btnDeleteChart")
        page.click("#btnConfirmOk")
        assert page.locator("#selectChart option").count() == 1
        assert page.is_disabled("#btnDeleteChart")

        # 7. Descargas reales (JSON, Multi, SVG, PNG)
        with page.expect_download() as dl_json:
            page.click("#btnExportJson")
        _verify_download(dl_json.value, b"{", "Web-TS JSON")

        with page.expect_download() as dl_multi:
            page.click("#btnExportWorkspace")
        _verify_download(dl_multi.value, b"{", "Web-TS Multi")

        with page.expect_download() as dl_svg:
            page.click("#btnExportSvg")
        _verify_download(dl_svg.value, b"<?xml", "Web-TS SVG")

        with page.expect_download() as dl_png:
            page.click("#btnExportPng")
        _verify_download(dl_png.value, b"\x89PNG", "Web-TS PNG")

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
    port = 18991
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
            page.get_by_role("button", name="Ajustar").click()

            # 6. Modal Datos SGC
            page.get_by_role("button", name="Datos SGC").click()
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

            page.get_by_role("button", name="+", exact=True).first.click()
            time.sleep(0.4)
            page.get_by_role("button", name="Renombrar", exact=True).click()
            time.sleep(0.3)
            page.get_by_label("Nombre del Organigrama").fill("Organigrama Planta Sur")
            page.get_by_role("button", name="Guardar Nombre", exact=True).click()
            time.sleep(0.4)
            page.get_by_role("button", name="Borrar", exact=True).click()
            time.sleep(0.2)
            page.get_by_role("button", name="Confirmar", exact=True).click()
            time.sleep(0.4)
            assert page.get_by_role("button", name="Borrar", exact=True).is_disabled()

            # 8. Descargas reales (SVG, PNG, Excel, PDF, JSON, Multi)
            for btn_name, prefix, tag in [
                ("SVG", b"<?xml", "Py-Exe SVG"),
                ("PNG", b"\x89PNG", "Py-Exe PNG"),
                ("Excel", b"PK", "Py-Exe Excel"),
                ("Exportar PDF", b"%PDF-", "Py-Exe PDF"),
                ("Guardar JSON", b"{", "Py-Exe JSON"),
                ("Respaldo Multi", b"{", "Py-Exe Multi"),
            ]:
                with page.expect_download() as dl:
                    page.get_by_role("button", name=btn_name, exact=True).click()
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
    """Ejecuta la suite E2E real sobre Microsoft Edge."""
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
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
