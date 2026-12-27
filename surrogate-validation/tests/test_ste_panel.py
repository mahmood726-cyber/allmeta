"""Cut-off panel in a real browser: it follows the trials on screen, fails closed, logs no errors, and its R script agrees.

Set ALM_R_LIBS to a library folder that holds pROC and metafor if they are not in the default one."""

import os
import subprocess
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
CHROME = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
RSCRIPT = os.environ.get("ALM_RSCRIPT", "C:/Program Files/R/R-4.6.0/bin/Rscript.exe")
TRIALS = "\n".join(["A, -1.80, -0.36, 0.080", "B, -1.03, -0.27, 0.110", "C, -1.03, -0.21, 0.090", "D, -1.00, -0.25, 0.070", "E, -1.29, -0.27, 0.045",
                    "F, -1.07, -0.20, 0.150", "G, -1.09, -0.58, 0.130", "H, -1.45, -0.16, 0.040", "I, -0.43, -0.05, 0.035", "J, -0.15, 0.03, 0.090"])


@pytest.fixture(scope="module")
def pg():
    sync_api = pytest.importorskip("playwright.sync_api")

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    pw = sync_api.sync_playwright().start()
    br = pw.chromium.launch(**({"executable_path": str(CHROME)} if CHROME.exists() else {}), headless=True)
    page = br.new_context(accept_downloads=True).new_page()
    page.problems = []
    page.on("pageerror", lambda e: page.problems.append(str(e)))
    page.on("console", lambda m: page.problems.append(m.text) if m.type == "error" and "favicon" not in m.text and "frame-ancestors" not in m.text else None)
    page.goto(f"http://127.0.0.1:{srv.server_address[1]}/surrogate-validation/", wait_until="load", timeout=120000)
    page.wait_for_selector("#ste-panel")
    yield page
    br.close()
    pw.stop()
    srv.shutdown()


def test_follows_the_trials_and_fails_closed(pg):
    assert pg.is_disabled("#ste-r")
    pg.click("#btn-example")
    first = pg.inner_text("#ste-result")
    assert "Model cut-off" in first and "AUC" in first and pg.is_enabled("#ste-r")
    pg.fill("#f-data", TRIALS)
    assert "of 10 trials" in pg.inner_text("#ste-result")
    pg.select_option("#ste-s", "higher")
    assert "refused" in pg.inner_text("#ste-result")
    pg.select_option("#ste-s", "lower")
    pg.fill("#f-data", "\n".join(TRIALS.split("\n")[:2]))
    assert "Enter trials first" in pg.inner_text("#ste-result") and pg.is_disabled("#ste-r")
    assert pg.problems == []


def test_no_sideways_scroll_on_a_phone(pg):
    pg.fill("#f-data", TRIALS)
    pg.set_viewport_size({"width": 390, "height": 844})
    assert pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
    pg.set_viewport_size({"width": 1280, "height": 800})


def test_downloaded_r_script_matches(pg, tmp_path):
    if not Path(RSCRIPT).exists():
        pytest.skip("Rscript not found")
    env = dict(os.environ)
    if env.get("ALM_R_LIBS"):
        env["R_LIBS"] = env["ALM_R_LIBS"]
    if subprocess.run([RSCRIPT, "-e", "stopifnot(requireNamespace('pROC'), requireNamespace('metafor'))"], env=env, capture_output=True).returncode:
        pytest.skip("pROC or metafor not installed")
    for name in ("trials", "example"):
        pg.fill("#f-data", TRIALS) if name == "trials" else pg.click("#btn-example")
        with pg.expect_download() as dl:
            pg.click("#ste-r")
        p = tmp_path / (name + ".R")
        dl.value.save_as(str(p))
        r = subprocess.run([RSCRIPT, str(p)], env=env, capture_output=True, text=True, timeout=300)
        assert r.returncode == 0 and r.stdout.strip().splitlines()[-1].startswith("MATCH"), r.stdout + r.stderr
