"""Offline Chromium regression: a decimal-comma row with an optional design must be refused, not misread.

"A, B, -0,30, 0.10" has five comma-separated cells, which the parser read as effect -0, SE 30 and design "0.10":
every cell was valid, so the row was accepted and the omnibus test ran on an SE of 30. (The all-comma form
"A, B, -0,30, 0,10" has six cells and is already refused.) Sibling pages (multiplicative-nma, nma-meta-reg,
nma-survival-nph) refuse this reading.

    PW_CHANNEL=msedge python -m pytest nma-global-inconsistency/tests/test_decimal_comma.py -q
"""
from pathlib import Path
from urllib.parse import unquote, urlparse
import mimetypes
import os

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
ORIGIN = "http://127.0.0.1:8000"


@pytest.fixture
def page():
    def local_file(route):
        url = urlparse(route.request.url)
        path = (ROOT / unquote(url.path).lstrip("/")).resolve()
        if url.netloc != "127.0.0.1:8000" or not path.is_relative_to(ROOT) or not path.is_file():
            route.abort()
            return
        route.fulfill(body=path.read_bytes(), content_type=mimetypes.guess_type(path)[0] or "application/octet-stream")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.environ.get("PW_CHANNEL") or None)
        context = browser.new_context(service_workers="block")
        context.route("**/*", local_file)
        page = context.new_page()
        page.goto(ORIGIN + "/nma-global-inconsistency/index.html")
        yield page
        browser.close()


GOOD = "A, B, -0.30, 0.10\nA, B, -0.32, 0.08\nA, C, -0.20, 0.12\nB, C, 0.10, 0.11\nA, C, -0.25, 0.10\nB, C, 0.08, 0.13"


def run(page, text):
    page.locator("#src").fill(text)
    page.locator("#btn-run").click()
    return page.locator("#lr-result").inner_text(), page.locator("#cmp-body tr").count()


def test_good_rows_still_run(page):
    msg, rows = run(page, GOOD)
    assert rows == 2 and "ΔQ" in msg


@pytest.mark.parametrize("bad_row", ["A, B, -0,30, 0.10", "A, B, 0,5, 1", "A, B, -0.30, 0,10, AB"],
                         ids=["effect-comma", "integer-se", "se-comma-with-design"])
def test_five_cell_decimal_comma_row_is_refused(page, bad_row):
    msg, rows = run(page, bad_row + "\n" + GOOD.split("\n", 1)[1])
    assert rows == 0                                   # nothing fitted on the misread row
    assert "Line 1" in msg and "decimal" in msg


def test_numeric_design_label_next_to_decimal_numbers_is_kept(page):
    # "A, B, -0.30, 0.10, 1": effect and SE carry a point, so "1" is a design label, not a digit string.
    msg, rows = run(page, GOOD.replace("A, B, -0.30, 0.10", "A, B, -0.30, 0.10, 1"))
    assert rows == 2 and "ΔQ" in msg
