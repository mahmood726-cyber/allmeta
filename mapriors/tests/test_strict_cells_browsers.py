"""[B6] Strict data-table cells in real browsers: mapriors served over HTTP in Google Chrome and Microsoft Edge (system
installs, Playwright channels) and Playwright WebKit (PW_WEBKIT=<path to Playwright.exe> to pick the build).

Requirement: a value typed into the data table is used only if the whole cell is a number, and events and n only if it
is a whole number (R's as.numeric of the whole cell, strict_cells.R); a row that is not used is named on the page.
Typed "23.7" events must not be used as 23; typed "1e2" n is 100; a CSV with the same cells loads the same rows.
Skipped when Playwright or a browser is missing.
"""
import contextlib
import functools
import http.server
import os
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
pw = pytest.importorskip("playwright.sync_api")
BROWSERS = {"chrome": ("chromium", {"channel": "chrome"}), "msedge": ("chromium", {"channel": "msedge"}),
            "webkit": ("webkit", {"executable_path": os.environ["PW_WEBKIT"]} if os.environ.get("PW_WEBKIT") else {})}


@pytest.fixture(scope="module")
def served_root():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield "http://127.0.0.1:%d" % srv.server_address[1]
    srv.shutdown()


@pytest.mark.parametrize("name", list(BROWSERS))
def test_strict_cells_in_browser(name, served_root):
    kind, kw = BROWSERS[name]
    with pw.sync_playwright() as p:
        try:
            browser = getattr(p, kind).launch(**kw)
        except Exception as e:
            pytest.skip("%s not available: %s" % (name, str(e).splitlines()[0]))
        with contextlib.closing(browser):
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("dialog", lambda d: d.dismiss())
            page.goto(served_root + "/mapriors/index.html")
            page.wait_for_function("typeof addRow === 'function' && typeof sync === 'function'")
            page.select_option("#endpointType", "binary")
            page.evaluate("() => { clearAll(); addRow(); addRow(); addRow(); }")
            rows = page.locator("#dataBody tr")
            for i, (t, e, n) in enumerate([("A", "23.7", "100"), ("B", "12", "100"), ("C", "1", "1e2")]):
                rows.nth(i).locator('[data-f="trial"]').fill(t)
                rows.nth(i).locator('[data-f="events"]').fill(e)
                rows.nth(i).locator('[data-f="n"]').fill(n)
            got = page.evaluate("() => studies.map(s => [s.trial, s.events, s.n])")
            assert got == [["B", 12, 100], ["C", 1, 100]], (name, "typed", got)
            notice = page.inner_text("#tableNotice")
            assert "row 1 (A)" in notice and "23.7" in notice, (name, notice)
            assert rows.nth(0).locator('[data-f="events"]').get_attribute("aria-invalid") == "true", name
            page.evaluate("() => parseCSVAndLoad('trial;events;n\\nA;23.7;100\\nB;12;100\\nC;1;1e2\\nD;5;2,5\\n', 't.csv')")
            got = page.evaluate("() => studies.map(s => [s.trial, s.n])")
            assert got == [["B", 100], ["C", 100]], (name, "csv", got)
            status = page.evaluate("() => document.getElementById('liveStatus').textContent")
            assert "2 rows were not loaded" in status and "(A)" in status and "(D)" in status, (name, status)
            assert not errors, (name, errors)
