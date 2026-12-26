"""Local browser workflow contract; blocks requests outside the local test server."""
import functools
import http.server
import threading
from pathlib import Path
import pytest


def test_local_workflow():
    sync = pytest.importorskip('playwright.sync_api').sync_playwright
    root = Path(__file__).resolve().parents[2]
    # Port 0: an OS-assigned free port, never a fixed one another lane or an orphan server may hold.
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root)))
    base = 'http://127.0.0.1:%d/' % server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync() as p:
            try:
                browser = p.chromium.launch(channel='chrome', headless=True)
            except Exception:
                try:
                    browser = p.chromium.launch(headless=True)
                except Exception as exc:
                    pytest.skip('No installed browser: ' + str(exc))
            try:
                page = browser.new_page(accept_downloads=True)
                page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
                errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.goto(base + 'median-to-mean/')
                page.wait_for_selector('#results-body tr')
                before = page.locator('#results-body').inner_text()
                page.fill('#q1', '')
                page.click('#btn-run')
                # L01 replaces defective archive P18: missing required quantiles clear the table.
                assert page.locator('#results-body tr').count() == 0
                assert page.locator('#q1').get_attribute('aria-invalid') == 'true'
                assert 'q1' in page.locator('#input-check').inner_text()
                assert 'No estimate is shown' in page.locator('#warn-slot').inner_text()
                page.fill('#q1', '3.5')
                page.click('#btn-run')
                assert page.locator('#results-body').inner_text() == before
                page.locator('summary').click()
                page.fill('#csv-input', 'n,q1,m,q3\n50,3,4,6')
                page.click('#btn-import')
                assert page.locator('#scenario').input_value() == 'C3'
                with page.expect_download() as event:
                    page.click('#export-json')
                import json
                data = json.loads(Path(event.value.path()).read_text())
                assert data['payload']['inputs']['m'] == 4
                assert len(data['payload']['results']['estimates']) == 3
                with page.expect_download() as event:
                    page.click('#export-csv')
                assert 'sha256' in Path(event.value.path()).read_text()
                page.set_input_files('#csv-file', {'name':'summary.csv','mimeType':'text/csv','buffer':b'n,a,m,b\n50,1,4,9'})
                # wait_for_function polls with eval, which the page's CSP (no 'unsafe-eval') blocks; expect() does not.
                pytest.importorskip('playwright.sync_api').expect(page.locator('#scenario')).to_have_value('C2')
                assert page.locator('#results-body tr').count() == 2
                assert not errors, errors
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
