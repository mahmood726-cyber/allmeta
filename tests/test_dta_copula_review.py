"""PR 1181 browser regressions; requests are fulfilled from this checkout offline."""
import mimetypes
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

import pytest

pytest.importorskip("playwright.sync_api")
from playwright.sync_api import expect, sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8000"
# Synthetic regression input, not research evidence.
FOUR_STUDIES = "study,TP,FN,FP,TN\nA,20,5,3,40\nB,7,2,3,21\nC,12,2,1,30\nD,8,5,4,20"


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as pw:
        instance = pw.chromium.launch(channel=os.environ.get("PW_CHANNEL") or None)
        try:
            yield instance
        finally:
            instance.close()


@pytest.fixture
def page(browser):
    context = browser.new_context()
    def serve(route):
        source = (ROOT / unquote(urlparse(route.request.url).path).lstrip("/")).resolve()
        if route.request.url.startswith(URL + "/") and source.is_relative_to(ROOT) and source.is_file():
            route.fulfill(body=source.read_bytes(), content_type=mimetypes.guess_type(source)[0] or "application/octet-stream")
        else:
            route.abort()
    context.route("**/*", serve)
    page = context.new_page()
    page.set_default_timeout(60000)
    page.goto(URL + "/dta-glmm/index.html")
    expect(page.locator("#tbl-main")).to_be_visible()
    expect(page.locator("#cop-run")).to_be_visible()
    yield page
    context.close()


@pytest.mark.parametrize("dispatch_input", [True, False], ids=["typed-edit", "programmatic-edit"])
def test_fit_refuses_stale_analysis_and_recovers_after_run(page, dispatch_input):
    if dispatch_input:
        page.locator("#f-data").fill(FOUR_STUDIES)
    else:
        page.locator("#f-data").evaluate("(el, text) => el.value = text", FOUR_STUDIES)
    page.locator("#cop-run").click()
    assert page.locator("#cop-table").count() == 0, "must not fit the cached 14-study data"
    expect(page.locator("#cop-result")).to_contain_text("Run the analysis")
    expect(page.locator("#cop-r")).to_be_disabled()
    assert page.evaluate("window.__almDtaCopula == null")
    page.locator("#btn-run").click()
    page.locator("#cop-run").click()
    expect(page.locator("#cop-table caption")).to_contain_text("4 studies")
    expect(page.locator("#cop-r")).to_be_enabled()


def test_example_change_invalidates_fit_and_download_then_refits_current_data(page):
    page.locator("#cop-run").click()
    expect(page.locator("#cop-table caption")).to_contain_text("14 studies")
    expect(page.locator("#cop-r")).to_be_enabled()
    page.locator("#f-example").select_option("skin_tests")
    assert page.evaluate("window.__almDtaGlmm.studies.length") == 10
    assert page.locator("#cop-r").is_disabled(), "old example must no longer be downloadable"
    assert page.locator("#cop-table").count() == 0
    assert page.evaluate("window.__almDtaCopula == null")
    expect(page.locator("#cop-result")).to_contain_text("changed")
    page.locator("#cop-run").click()
    expect(page.locator("#cop-table caption")).to_contain_text("10 studies")
    expect(page.locator("#cop-r")).to_be_enabled()
    assert page.evaluate("window.__almDtaCopula.data.TP") == page.evaluate("window.__almDtaGlmm.studies.map(s => s.tp)")
