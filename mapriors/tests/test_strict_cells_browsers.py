"""[B6] Strict data-table cells in real browsers: mapriors served over HTTP in Google Chrome and Microsoft Edge (system
installs, Playwright channels) and Playwright WebKit (PW_WEBKIT=<path to Playwright.exe> to pick the build).

Requirement: a value typed into the data table is used only if the whole cell is a number, and events and n only if it
is a whole number (R's decision per cell: strict_cells.R writes strict_cells.json); a row that is not used is named on
the page. Typed "23.7" events must not be used as 23; typed "1e2" n is 100; a CSV with the same cells loads the same
rows, and the rows it did not load stay named (#csvImportNotice) after the table is re-synced.
Skipped only when Playwright is not installed or the browser executable is genuinely missing; any other launch error
fails.
"""
import contextlib
import functools
import http.server
import json
import os
import re
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
ORACLE = json.loads((Path(__file__).resolve().parent / "strict_cells.json").read_text(encoding="utf-8"))
BROWSERS = {"chrome": ("chromium", {"channel": "chrome"}), "msedge": ("chromium", {"channel": "msedge"}),
            "webkit": ("webkit", {"executable_path": os.environ["PW_WEBKIT"]} if os.environ.get("PW_WEBKIT") else {})}
# Playwright's messages for "this browser is not installed here" -- the only launch failures that may skip.
MISSING = re.compile(r"Executable doesn't exist|distribution '[^']+' is not found|is not found at", re.I)

ORACLE_JS = r"""(cells) => {
  const MAXS = '9007199254740991';
  const ctx = {
    events: raw => ['binary', { trial: 'X', events: raw, n: MAXS }, 'trial;events;n\nX;' + raw + ';' + MAXS + '\n'],
    n: raw => ['binary', { trial: 'X', events: '0', n: raw }, 'trial;events;n\nX;0;' + raw + '\n'],
    mean: raw => ['continuous', { trial: 'X', mean: raw, sd: '1', n: '10' }, 'trial;mean;sd;n\nX;' + raw + ';1;10\n'],
    sd: raw => ['continuous', { trial: 'X', mean: '0', sd: raw, n: '10' }, 'trial;mean;sd;n\nX;0;' + raw + ';10\n'] };
  const sel = document.getElementById('endpointType');
  const out = [];
  for (const c of cells) {
    const [type, row, csv] = ctx[c.field](c.raw);
    sel.value = type; sel.dispatchEvent(new Event('change'));
    clearAll(); addRow(row); sync();
    const t = studies.length === 1 ? [true, studies[0][c.field]] : [false, null];
    parseCSVAndLoad(csv, 't.csv');
    const k = studies.length === 1 ? [true, studies[0][c.field]] : [false, null];
    out.push({ field: c.field, raw: c.raw, R: [c.accept, c.value], typed: t, csv: k });
  }
  return out;
}"""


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


def launch(p, name):
    kind, kw = BROWSERS[name]
    try:
        return getattr(p, kind).launch(**kw)
    except Exception as e:  # noqa: BLE001 -- re-raised unless it is the "not installed" message
        if MISSING.search(str(e)):
            pytest.skip("%s not installed: %s" % (name, str(e).splitlines()[0]))
        raise


def test_launch_skips_only_a_missing_browser():
    class Fake:
        def __init__(self, msg):
            self.chromium = self.webkit = self
            self.msg = msg

        def launch(self, **kw):
            raise RuntimeError(self.msg)
    with pytest.raises(pytest.skip.Exception):
        launch(Fake("BrowserType.launch: Executable doesn't exist at C:\\x\\chrome.exe"), "chrome")
    with pytest.raises(pytest.skip.Exception):
        launch(Fake("BrowserType.launch: Chromium distribution 'msedge' is not found at C:\\y"), "msedge")
    with pytest.raises(RuntimeError):   # a crash, a timeout or a bad flag must fail, not skip
        launch(Fake("BrowserType.launch: Target page, context or browser has been closed"), "webkit")


@pytest.mark.parametrize("name", list(BROWSERS))
def test_strict_cells_in_browser(name, pw, served_root):
    with pw.sync_playwright() as p:
        browser = launch(p, name)
        with contextlib.closing(browser):
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("dialog", lambda d: d.dismiss())
            page.goto(served_root + "/mapriors/index.html")
            page.wait_for_function("typeof addRow === 'function' && typeof sync === 'function'")
            page.select_option("#endpointType", "binary")
            # (1) REAL TYPING: empty rows are added, then every value is typed into the input with .fill(), which fires
            #     the page's own input events. Includes "1.2e1" (= 12, a whole count) and "9007199254740993" (not safe).
            page.evaluate("() => { clearAll(); addRow(); addRow(); addRow(); addRow(); addRow(); }")
            rows = page.locator("#dataBody tr")
            typed = [("A", "23.7", "100"), ("B", "12", "100"), ("C", "1", "1e2"), ("P", "9007199254740993", "9007199254740992"),
                     ("E", "1.2e1", "100")]
            for i, (t, e, n) in enumerate(typed):
                rows.nth(i).locator('[data-f="trial"]').fill(t)
                rows.nth(i).locator('[data-f="events"]').fill(e)
                rows.nth(i).locator('[data-f="n"]').fill(n)
            got = page.evaluate("() => studies.map(s => [s.trial, s.events, s.n])")
            assert got == [["B", 12, 100], ["C", 1, 100], ["E", 12, 100]], (name, "typed", got)
            notice = page.inner_text("#tableNotice")
            assert "row 1 (A)" in notice and "23.7" in notice and "row 4 (P)" in notice, (name, notice)
            assert rows.nth(0).locator('[data-f="events"]').get_attribute("aria-invalid") == "true", name
            # a row whose numbers are cleared by typing drops its rate
            assert rows.nth(1).locator('[data-f="rate"]').inner_text() == "12.0%", name
            rows.nth(1).locator('[data-f="events"]').fill("")
            rows.nth(1).locator('[data-f="n"]').fill("")
            assert rows.nth(1).locator('[data-f="rate"]').inner_text() == "—", (name, "stale rate")
            # (2) CSV IMPORT through parseCSVAndLoad: same cells; the rows not loaded stay named after a further sync()
            page.evaluate("() => parseCSVAndLoad('trial;events;n\\nA;23.7;100\\nB;12;100\\nC;1;1e2\\nD;5;2,5\\n', 't.csv')")
            got = page.evaluate("() => studies.map(s => [s.trial, s.n])")
            assert got == [["B", 100], ["C", 100]], (name, "csv", got)
            status = page.evaluate("() => document.getElementById('liveStatus').textContent")
            assert "2 rows were not loaded" in status and "(A)" in status and "(D)" in status, (name, status)
            page.evaluate("() => sync()")
            assert page.is_visible("#csvImportNotice"), (name, "csv notice hidden after sync")
            csv_notice = page.inner_text("#csvImportNotice")
            assert "(A)" in csv_notice and "(D)" in csv_notice, (name, csv_notice)
            page.evaluate("() => clearAll()")
            assert not page.is_visible("#csvImportNotice"), (name, "csv notice not cleared by clearAll")
            # (3) CSV records and quoted fields as R reads them (strict_cells.json csv_cases: quoted delimiters, quoted
            #     newlines, field counts, unclosed quotes)
            for cc in ORACLE["csv_cases"]:
                # a refused import leaves the table as it was, so start each text from an empty table
                got = page.evaluate("(t) => { clearAll(); parseCSVAndLoad(t, 't.csv'); return studies.map(s => [s.trial, s.events, s.n]); }", cc["text"])
                assert got == cc["rows"], (name, cc["name"], got)
                if cc["refused"]:
                    assert "not closed" in page.inner_text("#csvImportNotice"), (name, cc["name"])
            # (4) R ORACLE CELLS via addRow(values) and parseCSVAndLoad (not typed key by key; that is (1)): the page
            #     decides every cell as R does, with R's value
            res = page.evaluate(ORACLE_JS, ORACLE["cells"])
            bad = [r for r in res if r["typed"] != r["R"] or r["csv"] != r["R"]]
            assert len(res) == len(ORACLE["cells"]) and not bad, (name, bad)
            assert not errors, (name, errors)
