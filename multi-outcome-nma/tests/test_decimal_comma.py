"""Offline Chromium regression: a decimal-comma paste must be refused, not read as extra outcomes.

"S1, A, B, -0,30, 0,10" splits at every comma into the cells -0 | 30 | 0 | 10, which the parser read as TWO
outcomes (effect -0 with SE 30, effect 0 with SE 10). Every cell was a valid number, so nothing was refused:
the table showed K = 2 outcomes with SEs of 17 and 21 and an effect of exactly 0. The sibling pages
(multiplicative-nma, nma-meta-reg, nma-survival-nph) already refuse this reading.

    PW_CHANNEL=msedge python -m pytest multi-outcome-nma/tests/test_decimal_comma.py -q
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
    # Fulfil only checkout files: no server, CDN or external network.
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
        page.goto(ORIGIN + "/multi-outcome-nma/index.html")
        yield page
        browser.close()


def fit(page, text, ref="A"):
    page.locator("#src").fill(text)
    page.locator("#f-ref").fill(ref)
    page.locator("#btn-run").click()
    return page.locator("#meta").inner_text(), page.locator("#effects tbody tr").count()


ONE_OUTCOME_POINT = "S1, A, B, -0.30, 0.10\nS2, A, B, -0.25, 0.11\nS3, A, C, -0.45, 0.12\nS4, B, C, -0.15, 0.11"
ONE_OUTCOME_COMMA = ONE_OUTCOME_POINT.replace(".", ",")
TWO_OUTCOME_COMMA = (
    "S1, A, B, -0,30, 0,10, -0,35, 0,12\nS2, A, B, -0,25, 0,11, -0,32, 0,13\n"
    "S3, A, C, -0,45, 0,12, -0,50, 0,15\nS4, B, C, -0,15, 0,11, -0,18, 0,13"
)


def test_point_decimals_still_fit(page):
    meta, rows = fit(page, ONE_OUTCOME_POINT)
    assert meta.startswith("K = 1 outcomes, m = 4 studies")
    assert rows == 2


@pytest.mark.parametrize("text", [ONE_OUTCOME_COMMA, TWO_OUTCOME_COMMA], ids=["one-outcome", "two-outcome"])
def test_decimal_comma_rows_are_refused_not_read_as_extra_outcomes(page, text):
    meta, rows = fit(page, text)
    assert "Nothing was calculated" in meta and "Line 1" in meta and "decimal point" in meta
    assert rows == 0          # no fitted effects left on screen
    assert not meta.startswith("K = ")


def test_all_integer_two_outcome_row_is_refused_with_a_fix_that_works(page):
    # Genuinely integer data (2 outcomes: effect 2 / SE 1 and effect 3 / SE 2) has the same shape; the refusal says
    # how to write it unambiguously, and that form must be accepted.
    ints = "S1, A, B, 2, 1, 3, 2\nS2, A, B, 2, 1, 3, 2\nS3, A, C, 4, 1, 5, 2"
    meta, rows = fit(page, ints)
    assert "Nothing was calculated" in meta and rows == 0
    meta, rows = fit(page, ints.replace(", 2, 1, 3, 2", ", 2.0, 1.0, 3.0, 2.0").replace(", 4, 1, 5, 2", ", 4.0, 1.0, 5.0, 2.0"))
    assert meta.startswith("K = 2 outcomes") and rows == 4
