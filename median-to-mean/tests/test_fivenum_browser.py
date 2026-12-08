"""B8: the conv.fivenum skewness test and log-normal estimates render in a real browser without page errors."""
import functools
import http.server
import json
import threading
from pathlib import Path
import pytest

ORACLE = json.loads((Path(__file__).parent / 'fixtures' / 'fivenum-oracle.json').read_text())


def test_fivenum_panel_in_browser():
    sync = pytest.importorskip('playwright.sync_api').sync_playwright
    root = Path(__file__).resolve().parents[2]
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root)))
    base = 'http://127.0.0.1:%d/' % server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync() as p:
            try:
                browser = p.chromium.launch(headless=True)
            except Exception as exc:
                pytest.skip('No installed browser: ' + str(exc))
            try:
                page = browser.new_page()
                page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
                errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.goto(base + 'median-to-mean/')
                page.wait_for_selector('#results-body tr')
                assert 'no significant skewness' in page.locator('#fivenum-check').inner_text()
                c = next(x for x in ORACLE['cases'] if x['id'] == 'C2-skewed')
                page.select_option('#scenario', 'C2')
                for k in ('n', 'a', 'm', 'b'):
                    page.fill('#' + k, str(c[k]))
                page.click('#btn-run')
                text = page.locator('#fivenum-check').inner_text()
                assert 'significant skewness' in text and 'would not estimate' in text
                assert ('mean %.3f, SD %.3f' % (c['lnorm']['mean'], c['lnorm']['sd'])) in text
                page.fill('#m', '50')   # unordered: refused, the panel is cleared and hidden
                page.click('#btn-run')
                assert not page.locator('#fivenum-check').is_visible()
                assert errors == []
            finally:
                browser.close()
    finally:
        server.shutdown()
