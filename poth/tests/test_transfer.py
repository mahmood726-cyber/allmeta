"""Local browser integration: no external requests or package installation."""
import json
from pathlib import Path

import pytest

# Skip (never pass) without Playwright, BEFORE importing the shared fixture: test_lim_fixes skips at import time, so a
# plain `from ... import` there raised ImportError in CI's playwright-less pytest job (PR 661) instead of skipping.
pytest.importorskip("playwright.sync_api", exc_type=ImportError)
from poth.tests.test_lim_fixes import browser_ctx  # noqa: E402


def test_csv_upload_and_reproducible_downloads(browser_ctx):
    browser, url = browser_ctx
    context = browser.new_context(accept_downloads=True)
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url.split('/poth/')[0] + '/') else route.abort())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        page.goto(url)
        assert page.inner_text("#out .big") == "0.629"
        page.locator("summary").click()
        source = 'score,treatment\n0.8,"Drug A, oral"\n0.2,Drug B'
        page.locator("#csv-file").set_input_files({"name": "scores.csv", "mimeType": "text/csv", "buffer": source.encode()})
        page.wait_for_function("document.getElementById('transfer-status').textContent.includes('imported and checked')")
        assert "Drug A, oral" in page.inner_text("#out table")
        downloads = {}
        for kind in ["json", "csv", "r"]:
            with page.expect_download() as event:
                page.locator("#export-" + kind).click()
            downloads[kind] = Path(event.value.path()).read_text(encoding="utf-8")
        record = json.loads(downloads["json"])
        assert record["payload"]["sourceCSV"] == source
        assert record["payload"]["results"]["n"] == 2
        assert record["checksum"] in downloads["csv"]
        assert record["checksum"] in downloads["r"]
        assert "poth::poth(x = scores)" in downloads["r"]
        assert "install.packages" not in downloads["r"]
        page.locator("#csv-paste").fill('score,treatment\n0.8,A,extra')
        page.locator("#btn-import").click()
        assert "line 2" in page.inner_text("#transfer-status")
        assert page.locator("#export-json").is_disabled()
        assert page.locator("#out .big").count() == 0
        page.locator("#btn-example").click()
        assert page.inner_text("#out .big") == "0.629"
        page.locator("#data").fill("bad\n0.2,B")
        assert page.locator("#export-json").is_disabled()
        assert not errors
    finally:
        context.close()
