"""Calibrated R2 interval in a real browser: runs on request for six-column trials, can be stopped, clears when the trials change, logs no errors."""

import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
CHROME = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")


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
    page.goto(f"http://127.0.0.1:{srv.server_address[1]}/surrogate-validation/", wait_until="load", timeout=120000)
    page.wait_for_selector("#r2c", state="attached")
    yield page
    br.close()
    pw.stop()
    srv.shutdown()


def test_hidden_until_six_column_trials(pg):
    pg.click("#btn-example")
    assert not pg.is_visible("#r2c-go")
    pg.click("#btn-example-biv")
    assert pg.is_visible("#r2c-go") and pg.is_disabled("#r2c-r")


def test_stop_and_changed_trials_cancel_the_run(pg):
    pg.click("#r2c-go")
    pg.wait_for_selector("#r2c-out:has-text('Working')")
    pg.click("#r2c-stop")
    pg.wait_for_timeout(1500)
    assert pg.inner_text("#r2c-out") == "Stopped." and pg.is_enabled("#r2c-go")
    pg.click("#r2c-go")
    rows = pg.input_value("#f-data").strip().split("\n")
    pg.fill("#f-data", "\n".join(rows[:-1]))
    pg.wait_for_timeout(1500)
    assert pg.inner_text("#r2c-out") == "" and pg.is_disabled("#r2c-r")


def test_result_and_r_script(pg, tmp_path):
    pg.click("#btn-example-biv")
    pg.click("#r2c-go")
    pg.wait_for_selector("#r2c-out:has-text('Calibrated 95% interval')", timeout=400000)
    assert "from 10 trials" in pg.inner_text("#r2c-out") and pg.is_enabled("#r2c-r")
    with pg.expect_download() as d:
        pg.click("#r2c-r")
    f = tmp_path / "surrogate-r2-interval.R"
    d.value.save_as(str(f))
    code = f.read_text(encoding="utf-8")
    assert "metafor::rma.mv" in code and "undefined" not in code and "NaN" not in code
    pg.set_viewport_size({"width": 390, "height": 844})
    box = pg.evaluate("() => { const b = document.getElementById('r2c').getBoundingClientRect(); return [b.left, b.right, innerWidth]; }")
    assert box[0] >= 0 and box[1] <= box[2] + 1
    assert pg.problems == []
