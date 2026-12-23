"""revman-importer: the push message must say which displayed rows were NOT pushed.

The bus (ma-comparisons-v1) carries one outcome per push: the first non-empty DICH/CONTINUOUS
outcome of the selected comparison. tests/fixtures/revman/tiny.rm5 comparison 0 has a binary
outcome (3 rows) and a continuous outcome (2 rows). The preview lists all 5 rows, so a message
that says only "3 studies pushed" leaves the user to find out for themselves that 2 were left
out. Which rows are pushed is NOT changed here; only the message.
Needs python playwright + Chrome/Chromium; skips, never passes, without them.
"""
import functools
import http.server
import re
import socket
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "tests" / "fixtures" / "revman" / "tiny.rm5"
sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@pytest.fixture(scope="module")
def page():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(_Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        try:
            br = p.chromium.launch(channel="chrome", headless=True)
        except Exception:
            try:
                br = p.chromium.launch(headless=True)
            except Exception as e:
                pytest.skip(f"no Chromium available: {e}")
        pg = br.new_page()
        pg.goto(f"http://127.0.0.1:{port}/revman-importer/")
        yield pg
        br.close()
    srv.shutdown()


def _push(page, idx):
    page.set_input_files("#picker", str(FIXTURE))
    page.wait_for_function("document.getElementById('status').textContent.indexOf('Parsed') === 0")
    page.select_option("#comparison-pick", str(idx))
    page.click("#btn-push")
    page.wait_for_function("document.getElementById('push-status').textContent.length > 0")
    return page.inner_text("#push-status")


def test_mixed_outcome_comparison_says_how_many_rows_were_not_pushed(page):
    msg = _push(page, 0)
    assert "3 studies pushed" in msg, msg           # which rows are pushed is unchanged
    assert "2 rows not pushed" in msg, msg          # the continuous outcome's two rows
    assert "Bleeding score" in msg and "MD" in msg, msg
    assert re.search(r"one outcome per push", msg), msg  # and why
    # the bus really holds only the 3 binary studies
    n = page.evaluate("JSON.parse(localStorage.getItem('ma-comparisons-v1')).studies.length")
    assert n == 3


def test_single_outcome_comparison_has_no_not_pushed_note(page):
    msg = _push(page, 1)
    assert "1 studies pushed" in msg or "1 study pushed" in msg, msg
    assert "not pushed" not in msg, msg
