"""Offline browser contract; uses installed Playwright/Chrome, never downloads them."""
import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 8000), functools.partial(QuietHandler, directory=str(ROOT)))
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        try:
            page = browser.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.route('**/*', lambda route: route.continue_() if urlparse(route.request.url).netloc == '127.0.0.1:8000' else route.abort())
            page.goto('http://127.0.0.1:8000/influence/index.html')
            page.wait_for_function("document.querySelector('#b2-results tbody tr') !== null")
            assert page.locator('#parity-b2-panel').count() == 1
            assert page.locator('script[src="parity-b2.js"]').count() == 1
            before = page.evaluate("JSON.stringify(window.__almResults()) + document.getElementById('body').innerHTML")
            page.locator('#par-panel > summary').click()
            page.locator('#parity-b2-panel > summary').click()
            assert page.locator('#b2-results').is_visible()
            page.select_option('#b2-kind', 'weight')
            page.fill('#b2-row', '2')
            assert page.locator('#b2-matrix').inner_text().find('rows 2-') >= 0
            after = page.evaluate("JSON.stringify(window.__almResults()) + document.getElementById('body').innerHTML")
            assert before == after, 'presentation controls changed existing results'
            page.fill('#b2-row', '0')
            assert 'integers' in page.locator('#b2-message').inner_text()
            assert page.locator('#b2-matrix').inner_html() == ''
            page.fill('#b2-row', '1')
            with page.expect_download() as pending:
                page.locator('#b2-json').click()
            data = json.loads(Path(pending.value.path()).read_text(encoding='utf-8'))
            assert data['audit_rows'] == [52, 53, 55, 56, 58, 59]
            assert len(data['hat_matrix']) == len(data['input'])
            for i, s in enumerate(data['studies']):
                assert abs(s['response'] - (data['input'][i]['te'] - data['model']['estimate'])) < 1e-12
            with page.expect_download() as pending:
                page.locator('#b2-r').click()
            script = Path(pending.value.path()).read_text(encoding='utf-8')
            assert 'print(rstudent(res))' in script
            page.fill('#src', 'invalid input')
            assert page.locator('#b2-results').inner_html() == ''
            assert page.locator('#b2-json').is_disabled()
            page.fill('#src', '0, 1e-9, <img src=x onerror=alert(1)>\n0, 1, B\n0, 1, C')
            page.locator('#btn-run').click()
            page.wait_for_function("document.querySelector('#b2-results').textContent.includes('leverage')")
            assert 'unstable' in page.locator('#b2-results').inner_text()
            assert page.locator('#b2-results img').count() == 0
            assert page.locator('#b2-results').text_content().find('<img') >= 0
            assert not errors, errors
            print('PASS: browser mount, old-results invariance, matrix navigation/refusal, JSON/R downloads, stale clearing, high-leverage warning, escaped labels')
        finally:
            browser.close()
finally:
    server.shutdown()
    server.server_close()
