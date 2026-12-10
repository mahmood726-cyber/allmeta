"""[B6] Cochran Q p-value in real browsers: mapriors served over HTTP in Google Chrome and Microsoft Edge (system
installs, Playwright channels) and Playwright WebKit (PW_WEBKIT=<path to Playwright.exe> to pick the build).

Requirement: the p-value the prior-data conflict banner uses equals R's pchisq(Q, df, lower.tail = FALSE) to 1e-9
relative on every point of cochran_q_p.json, and the banner itself, for Q = 2.65 on 1 df (R 0.1036), is green and
shows p = 0.104. Skipped when Playwright or a browser is missing.
"""
import contextlib
import functools
import http.server
import json
import os
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
GRID = json.loads((Path(__file__).parent / "cochran_q_p.json").read_text(encoding="utf-8"))["cases"]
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
def test_cochran_q_p_in_browser(name, pw, served_root):
    kind, kw = BROWSERS[name]
    with pw.sync_playwright() as p:
        try:
            browser = getattr(p, kind).launch(**kw)
        except Exception as e:  # skip only when the browser is genuinely not installed; any other launch error fails
            msg = str(e)
            if "Executable doesn't exist" in msg or "is not found at" in msg or "distribution" in msg and "not found" in msg:
                pytest.skip("%s not installed: %s" % (name, msg.splitlines()[0]))
            raise
        with contextlib.closing(browser):
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(served_root + "/mapriors/index.html")
            page.wait_for_function("typeof runAutoConflictDetection === 'function' && typeof chi2CDF === 'function'")
            got = page.evaluate("(g) => g.map(c => typeof chi2Upper === 'function' ? chi2Upper(c.Q, c.df) : 1 - chi2CDF(c.Q, c.df))", GRID)
            bad = [(c["Q"], c["df"], a, c["p"]) for c, a in zip(GRID, got) if not abs(a - c["p"]) <= 1e-9 * max(c["p"], 1e-300)]
            assert not bad, "%s: %d/%d grid points differ from R, e.g. %r" % (name, len(bad), len(GRID), bad[:3])
            html = page.evaluate("""() => { studies = [{trial:'S0'},{trial:'S1'}];
                mapResult = { type: 'binary', Q: 2.65, k: 2, yi: [0, 0], vi: [0.1, 0.1], map_mu: 0, map_se: 0.5 };
                runAutoConflictDetection(); const b = document.getElementById('pdcAutoBanner'); return b.className + ' | ' + b.innerHTML; }""")
            assert "green" in html and "p=0.104" in html, (name, html)
            assert not errors, (name, errors)
