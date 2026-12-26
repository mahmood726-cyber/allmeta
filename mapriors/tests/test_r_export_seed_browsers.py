"""[B6] E8 in real browsers: mapriors served over HTTP in Google Chrome and Microsoft Edge (Playwright channels) and
Playwright WebKit (PW_WEBKIT=<path to Playwright.exe>).

Requirement (KNOWN_BUGS E8): after an analysis in the default RBesT-model mode, the script that "Export R Code"
downloads sets a seed before gMAP(), so two runs of it in R agree. The download is captured by replacing the page's
engineDownload with a recorder. Skipped when Playwright or a browser is missing.
"""
import contextlib
import functools
import http.server
import os
import re
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
BROWSERS = {"chrome": ("chromium", {"channel": "chrome"}), "msedge": ("chromium", {"channel": "msedge"}),
            "webkit": ("webkit", {"executable_path": os.environ["PW_WEBKIT"]} if os.environ.get("PW_WEBKIT") else {})}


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
def test_r_export_seed_in_browser(name, pw, served_root):
    kind, kw = BROWSERS[name]
    with pw.sync_playwright() as p:
        try:
            browser = getattr(p, kind).launch(**kw)
        except Exception as e:
            pytest.skip("%s not available: %s" % (name, str(e).splitlines()[0]))
        with contextlib.closing(browser):
            page = browser.new_page()
            page.on("dialog", lambda d: d.dismiss())
            page.goto(served_root + "/mapriors/index.html")
            page.wait_for_function("typeof exportRCode === 'function' && studies && studies.length > 0", timeout=30000)
            # The page runs its demo analysis on load (the Run button is disabled while it integrates); wait for it,
            # and run it only if it has not started.
            if page.evaluate("() => !(typeof mapResult !== 'undefined' && mapResult && mapResult.engine) && !document.getElementById('runBtn').disabled"):
                page.click("#runBtn")
            page.wait_for_function("typeof mapResult !== 'undefined' && mapResult && mapResult.engine", timeout=300000)
            script = page.evaluate("() => { let got = null; const keep = window.engineDownload;"
                                   " window.engineDownload = (n, t) => { got = t; }; try { exportRCode(); } finally { window.engineDownload = keep; } return got; }")
            assert script and "gMAP(" in script, (name, (script or "")[:200])
            head = script[:script.index("gMAP(")]
            assert re.search(r"set\.seed\(\s*\d+\s*\)", head), (name, head)
