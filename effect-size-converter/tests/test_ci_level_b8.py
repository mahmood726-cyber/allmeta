"""B8: the SE derived from a confidence interval assumed a 95% interval; a 90% or 99% CI (common in trial reports)
gave a silently wrong SE (16% too small for a 90% CI read as 95%). metafor::conv.wald takes the CI `level`.

Expected values: tests/fixtures/ci-level-oracle.json (Rscript, metafor conv.wald; see ci-level-oracle.R).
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
ORACLE = json.loads((Path(__file__).parent / "fixtures" / "ci-level-oracle.json").read_text())
RATIO = {"OR", "RR", "HR", "IRR"}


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


def _derive(pg, c, level):
    pg.select_option("#in-type", c["type"])
    pg.fill("#in-est", str(c["est"]))
    for k in ("der-t", "der-f", "der-p", "in-se"):
        pg.fill("#" + k, "")
    pg.fill("#der-lo", str(c["lo"]))
    pg.fill("#der-hi", str(c["hi"]))
    pg.select_option("#der-scale", "log" if c["type"] in RATIO else "raw")
    pg.fill("#der-level", level)
    pg.click("#btn-derive")


@pytest.mark.parametrize("c", ORACLE["cases"], ids=lambda c: "%s-%g" % (c["type"], c["level"]))
def test_se_from_ci_of_stated_level_matches_conv_wald(page, c):
    pg, errors = page
    _derive(pg, c, str(c["level"]))
    se = float(pg.input_value("#in-se"))
    assert abs(se - c["sei"]) <= 1e-12 * max(1.0, c["sei"]), (se, c["sei"])
    assert errors == []
    # The share link carries the level, so the link reproduces the SE on screen.
    assert pg.evaluate("() => window.__almSnapshot()['der-level']") == str(c["level"])
    exe = shutil.which("Rscript")
    if exe and subprocess.run([exe, "-e", "quit(status = if (requireNamespace('metafor', quietly = TRUE)) 0 else 1)"],
                              capture_output=True).returncode == 0:
        script = pg.evaluate("() => window.__escRScript()")
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "check.R"
            f.write_text(script)
            out = subprocess.run([exe, "--vanilla", str(f)], capture_output=True, text=True, timeout=120).stdout
        line = [ln for ln in out.splitlines() if ln.startswith("SE derived from the")]
        assert len(line) == 1 and line[0].rstrip().endswith("ok"), out


@pytest.mark.parametrize("level", ["0", "100", "120", "-5", "0.95", "0.9"])
def test_impossible_level_is_refused(page, level):
    pg, _ = page
    c = ORACLE["cases"][0]
    _derive(pg, c, level)
    assert "level" in pg.locator("#warn-slot").inner_text().lower()
    assert pg.locator("#results-body tr").count() == 0
