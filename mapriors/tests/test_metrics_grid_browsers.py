"""[B6] D8 in three browsers: after the page's default RBesT-model analysis, no two direct children of the MAP Prior
Summary grid (#metricsGrid) have intersecting boxes, at 1400x1000 (the P36 figure viewport), 1280x900 and 390x844.
Google Chrome and Microsoft Edge (Playwright channels) and Playwright WebKit (PW_WEBKIT=<path to Playwright.exe>).
Same requirement as tests/metrics_grid_layout.test.js (Chrome only, playwright-core); skipped if a browser is missing.
"""
import contextlib
import functools
import http.server
import os
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
BROWSERS = {"chrome": ("chromium", {"channel": "chrome"}), "msedge": ("chromium", {"channel": "msedge"}),
            "webkit": ("webkit", {"executable_path": os.environ["PW_WEBKIT"]} if os.environ.get("PW_WEBKIT") else {})}
VIEWS = [(1400, 1000), (1280, 900), (390, 844)]
OVERLAPS = """() => { const kids = [...document.getElementById('metricsGrid').children].map(e => e.getBoundingClientRect());
  const out = []; for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
    const a = kids[i], b = kids[j];
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.push([i, j]); }
  return { n: kids.length, out }; }"""


@pytest.fixture(scope="module")
def pw():
    # Imported here, not at module level: a module-level importorskip skips the whole file at collection, so a
    # folder whose only test file this is collects nothing and pytest exits 5 (run_pytest_folders.py fails).
    # Here every browser test is collected and reported as skipped when Playwright for Python is not installed.
    return pytest.importorskip("playwright.sync_api")


@pytest.fixture(scope="module")
def served_root():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield "http://127.0.0.1:%d" % srv.server_address[1]
    srv.shutdown()


@pytest.mark.parametrize("name", list(BROWSERS))
def test_metrics_grid_has_no_overlap(name, pw, served_root):
    kind, kw = BROWSERS[name]
    with pw.sync_playwright() as p:
        try:
            browser = getattr(p, kind).launch(**kw)
        except Exception as e:
            # Only a browser that is not installed is optional; any other launch failure fails the test.
            if not any(s in str(e) for s in ("Executable doesn't exist", "is not found at")):
                raise
            pytest.skip("%s not available: %s" % (name, str(e).splitlines()[0]))
        with contextlib.closing(browser):
            bad = []
            for w, h in VIEWS:
                page = browser.new_page(viewport={"width": w, "height": h})
                page.on("dialog", lambda d: d.dismiss())
                page.goto(served_root + "/mapriors/index.html", timeout=120000)
                page.wait_for_function("typeof mapResult !== 'undefined' && mapResult && mapResult.engine", timeout=300000)
                r = page.evaluate(OVERLAPS)
                if r["n"] < 2 or r["out"]:
                    bad.append("%dx%d: %d children, overlapping pairs %r" % (w, h, r["n"], r["out"]))
                page.close()
            assert not bad, "%s: %s" % (name, "; ".join(bad))
