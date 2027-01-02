"""RMST-difference panel in a real browser: it follows the stored arms, fails closed, logs no errors, and its R script agrees with survRM2.

Set ALM_R_LIBS to a library folder that holds survRM2 if it is not in the default one."""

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
    page.set_default_timeout(90000)
    page.problems = []
    page.on("pageerror", lambda e: page.problems.append(str(e)))
    page.on("console", lambda m: page.problems.append(m.text) if m.type == "error" and "favicon" not in m.text and "frame-ancestors" not in m.text else None)
    page.goto(f"http://127.0.0.1:{srv.server_address[1]}/km-reconstructor/", wait_until="load", timeout=120000)
    page.wait_for_selector("#rmst-panel")
    yield page
    br.close()
    pw.stop()
    srv.shutdown()


def store_two_arms(pg):
    """Arm 1: the page's current reconstruction. Arm 2: the same curve with survival raised."""
    pg.click("#btn-run")
    pg.click("#cmp-set1")
    curve = pg.input_value("#curve")
    lines = []
    for line in curve.strip().split("\n"):
        t, s = [float(x) for x in line.split(",")[:2]]
        lines.append(f"{t}, {round(s ** 0.6, 4) if s <= 1 else round(100 * (s / 100) ** 0.6, 2)}")
    pg.fill("#curve", "\n".join(lines))
    pg.click("#btn-run")
    pg.click("#cmp-set2")
    pg.fill("#curve", curve)


def test_follows_the_arms_and_fails_closed(pg):
    assert "Store both arms first" in pg.inner_text("#rmst-out") and pg.is_disabled("#rmst-r")
    store_two_arms(pg)
    out = pg.inner_text("#rmst-out")
    assert "small-sample 95% CI" in out and "usual 95% CI" in out and pg.is_enabled("#rmst-r")
    top = float(pg.input_value("#rmst-tau"))
    for bad in (str(top * 2), "0", "abc", "1,5"):
        pg.fill("#rmst-tau", bad)
        assert "not computed" in pg.inner_text("#rmst-out") and pg.is_disabled("#rmst-r")
    pg.fill("#rmst-tau", str(top / 2))
    assert "small-sample 95% CI" in pg.inner_text("#rmst-out")
    assert pg.problems == []


def test_reading_tolerance_bound(pg):
    """Needs both arms stored (the test above leaves them stored). The bound brackets the point difference and refuses bad input."""
    assert "Enter how closely" in pg.inner_text("#rmst-env-out")
    pg.fill("#rmst-tolt", "0.5")
    pg.fill("#rmst-tols", "0.01")
    out = pg.inner_text("#rmst-env-out")
    assert "Reading-tolerance bound" in out and "not a confidence interval" in out
    pg.fill("#rmst-tols", "abc")
    assert "numbers of 0 or more" in pg.inner_text("#rmst-env-out")
    pg.fill("#rmst-tols", "0.01")
    assert pg.problems == []


def test_no_sideways_scroll_on_a_phone(pg):
    pg.set_viewport_size({"width": 390, "height": 844})
    box = pg.evaluate("() => { const b = document.getElementById('rmst-panel').getBoundingClientRect(); return [b.left, b.right, innerWidth]; }")
    assert box[0] >= 0 and box[1] <= box[2] + 1
    pg.set_viewport_size({"width": 1280, "height": 900})


def test_r_script_matches_survrm2(pg, tmp_path):
    if not Path(RSCRIPT).exists():
        pytest.skip("Rscript not found")
    with pg.expect_download() as d:
        pg.click("#rmst-r")
    f = tmp_path / "rmst-difference.R"
    d.value.save_as(str(f))
    env = dict(os.environ)
    if env.get("ALM_R_LIBS"):
        env["R_LIBS"] = env["ALM_R_LIBS"]
    r = subprocess.run([RSCRIPT, str(f)], capture_output=True, text=True, timeout=300, env=env)
    assert r.returncode == 0, r.stderr
    assert r.stdout.count(" ok") == 3 and "MATCH (survRM2" in r.stdout and "MISMATCH" not in r.stdout, r.stdout


def test_clearing_the_arms_clears_the_result(pg):
    pg.click("#cmp-clear")
    assert "Store both arms first" in pg.inner_text("#rmst-out") and pg.is_disabled("#rmst-r")
    assert pg.problems == []
