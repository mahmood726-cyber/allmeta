"""[B6] bma-tau-priors at a 390 px phone width must not scroll sideways (break-test B6, 2026-12-23).

On main the page was 59 px wider than the viewport (document.scrollWidth - clientWidth), because (1) at <= 1000 px main is `grid-template-columns: 1fr`, a track that cannot shrink below the min-content of the page, and (2) the 6-column "Per-prior contributions" table is 401 px wide inside a 364 px panel.
Requirement: no horizontal page scroll at 390 px. Skipped when Playwright or Google Chrome is missing.
"""
import contextlib
import functools
import http.server
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent


@pytest.fixture(scope="module")
def served_root():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield "http://127.0.0.1:%d" % srv.server_address[1]
    srv.shutdown()


def test_no_sideways_scroll_at_390(served_root):
    pw = pytest.importorskip("playwright.sync_api")
    with pw.sync_playwright() as p:
        try:
            browser = p.chromium.launch(channel="chrome")
        except Exception as e:
            pytest.skip("chrome not available: %s" % str(e).splitlines()[0])
        with contextlib.closing(browser):
            page = browser.new_page(viewport={"width": 390, "height": 900})
            page.goto(served_root + "/bma-tau-priors/index.html")
            page.wait_for_timeout(800)
            overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert overflow <= 0, "bma-tau-priors scrolls sideways at 390 px: scrollWidth - clientWidth = %d px" % overflow
