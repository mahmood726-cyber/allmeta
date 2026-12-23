"""B8: SMD, MNLN, CVLN and SDLN in the 'From study data' panel, in a real browser, and the page's own R script.

Expected values: tests/fixtures/esplus-b8-oracle.json (Rscript, metafor escalc defaults; see esplus-b8-oracle.R).
When Rscript with metafor is installed, the R script the page writes for the result is run and must agree.
"""
import functools
import http.server
import json
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
ORACLE = json.loads((Path(__file__).parent / "fixtures" / "esplus-b8-oracle.json").read_text())
FIELDS = {"SMD": ["m1i", "sd1i", "n1i", "m2i", "sd2i", "n2i"], "MNLN": ["mi", "sdi", "ni"],
          "CVLN": ["mi", "sdi", "ni"], "SDLN": ["sdi", "ni"]}


def _has_r_metafor():
    r = shutil.which("Rscript")
    return bool(r) and subprocess.run([r, "-e", "quit(status = if (requireNamespace('metafor', quietly = TRUE)) 0 else 1)"],
                                      capture_output=True).returncode == 0


@pytest.fixture(scope="module")
def page():
    sync = pytest.importorskip("playwright.sync_api").sync_playwright
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT)))
    base = "http://127.0.0.1:%d/" % srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync() as p:
        try:
            browser = p.chromium.launch(headless=True)
        except Exception as exc:
            pytest.skip("No installed browser: " + str(exc))
        pg = browser.new_page()
        pg.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(base + "effect-size-converter/")
        yield pg, errors
        browser.close()
    srv.shutdown()


@pytest.mark.parametrize("case", ORACLE["cases"], ids=lambda c: c["measure"] + ("-refused" if c.get("error") else ""))
def test_panel_matches_escalc(page, case):
    pg, errors = page
    pg.select_option("#esp-measure", case["measure"])
    for k in FIELDS[case["measure"]]:
        pg.fill("#esp-" + k, str(case[k]))
    pg.click("#btn-esp")
    got = pg.evaluate("""() => { const o = {}; document.querySelectorAll('#esp-body [data-q]').forEach(t => { o[t.dataset.q] = Number(t.dataset.value); });
        return { q: o, refused: document.getElementById('esp-msg').classList.contains('err') }; }""")
    assert errors == []
    if case.get("error"):
        assert got["refused"] and got["q"] == {}
        return
    assert not got["refused"]
    for k in ("yi", "vi", "sei", "ci.lb", "ci.ub"):
        assert abs(got["q"][k] - case[k]) <= 1e-9 * max(1.0, abs(case[k])), k
    if not _has_r_metafor():
        return
    script = pg.evaluate("() => window.__escRScript()")
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "check.R"
        f.write_text(script)
        out = subprocess.run([shutil.which("Rscript"), "--vanilla", str(f)], capture_output=True, text=True, timeout=120).stdout
    lines = [ln for ln in out.splitlines() if ln.startswith("study data:")]
    assert len(lines) >= 5 and all(ln.rstrip().endswith("ok") for ln in lines), out
