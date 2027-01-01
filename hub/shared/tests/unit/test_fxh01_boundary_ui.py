"""Offline browser contracts: real page scripts and form events, one browser/worker."""
from pathlib import Path
from urllib.parse import unquote, urlsplit
import mimetypes
import pytest

ROOT = Path(__file__).resolve().parents[4]
BASE = "http://127.0.0.1:8000"

@pytest.fixture(scope="module")
def browser():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        yield browser
        browser.close()

@pytest.fixture
def page(browser):
    context = browser.new_context(service_workers="block")
    # Fulfil local URLs from the checkout: no sockets or external requests, and
    # no conflict with another job using port 8000. All scripts are production files.
    def serve(route):
        url = urlsplit(route.request.url)
        if url.netloc != "127.0.0.1:8000":
            route.abort()
            return
        target = (ROOT / unquote(url.path).lstrip("/")).resolve()
        if target.is_dir():
            target = target / "index.html"
        if not target.is_relative_to(ROOT) or not target.is_file():
            route.fulfill(status=404, body="Not found")
            return
        mime = mimetypes.guess_type(target)[0] or "application/octet-stream"
        route.fulfill(status=200, body=target.read_bytes(), content_type=mime)
    context.route("**/*", serve)
    page = context.new_page()
    page.set_default_timeout(10000)
    yield page
    context.close()

@pytest.mark.parametrize("assumed,message", [
    ("risk -1 per 1000", "assumed risk cannot be negative"),
    ("risk -.1 per 1000", "assumed risk cannot be negative"),
    ("0.1 per -1000", "denominator must be positive"),
])
def test_grade_compute_button_refuses_signed_invalid_risks(page, assumed, message):
    from playwright.sync_api import expect
    page.goto(BASE + "/grade-sof/")
    for field, value in {"assumed": assumed, "effect": "0.8", "ciLo": "0.6", "ciHi": "1.2"}.items():
        page.locator(f'[data-field="{field}"]').first.fill(value)
    page.locator('[data-field="effectType"]').first.select_option("RR")
    page.locator('[data-field="corresponding"]').first.fill("")
    page.locator('[data-action="compute-abs"]').first.click()
    expect(page.locator('[data-field="corresponding"]').first).to_have_value("")
    expect(page.locator("body")).to_contain_text(message)
    page.locator('[data-field="assumed"]').first.fill("100 per 1000")
    page.locator('[data-action="compute-abs"]').first.click()
    expect(page.locator('[data-field="corresponding"]').first).to_have_value("80 per 1,000 (60 to 120)")
    expect(page.locator("#sof-host")).to_contain_text("80 per 1,000 (60 to 120)")

@pytest.mark.parametrize("name", ["constructor", "__proto__"])
def test_analyse_duplicate_warning_matches_actual_study_ids(page, name):
    from playwright.sync_api import expect
    page.goto(BASE + "/analyse-my-data/")
    page.locator("#data").fill(f"study,yi,sei\n{name},0.1,0.2\nB,0.2,0.3")
    page.locator("#go").click()
    expect(page.locator("#out")).not_to_contain_text("Study label used more than once")
    page.locator("#data").fill(f"study,yi,sei\n{name},0.1,0.2\n{name},0.2,0.3")
    page.locator("#go").click()
    expect(page.locator("#out")).to_contain_text("Study label used more than once (row 2)")

def test_median_malformed_n_is_browser_sanitized_not_a_reachable_estimate(page):
    page.goto(BASE + "/median-to-mean/")
    page.locator("#n").evaluate("el => { el.value = '20cats'; }")
    assert page.locator("#n").input_value() == ""
    page.locator("#btn-run").click()
    assert page.evaluate("window.__almLastM2M().refused") is True
