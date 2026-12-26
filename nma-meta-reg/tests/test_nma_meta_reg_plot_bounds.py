"""Offline Chromium regression for single-value prediction marker bounds."""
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
    # Fulfil only checkout files: no server, CDN, WebR download, or external network.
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
        page.goto(ORIGIN + "/nma-meta-reg/index.html")
        yield page
        browser.close()


def all_pairs(n):
    # Synthetic geometry fixture, matching review-blockers.test.mjs; not research data.
    return "\n".join(
        f"S{i}_{j}_{x}, {chr(65+i)}, {chr(65+j)}, {0.1*(j-i)+0.01*(i+j)*x}, 0.2, {x}"
        for i in range(n) for j in range(i + 1, n) for x in [1, 2, 3]
    )


@pytest.mark.parametrize("predict", ["", "58,58"], ids=["mean", "duplicate-values"])
def test_single_value_markers_fit_rendered_plot(page, predict):
    page.locator("#src").fill(all_pairs(12))
    page.locator("#f-model").select_option("umie")
    page.locator("#f-method").select_option("FE")
    page.locator("#f-predict").fill(predict)
    page.get_by_role("button", name="Fit network meta-regression").click()
    assert page.locator("#pred tbody tr").first.locator("td").count() == 67
    markers = page.locator("#plot-host circle")
    assert markers.count() == 66
    assert page.locator("#plot-host polyline").count() == 0
    bounds = markers.evaluate_all("""nodes => nodes.map(node => {
        const svg = node.ownerSVGElement, view = svg.viewBox.baseVal;
        const box = node.getBBox(), screen = node.getBoundingClientRect();
        const viewport = svg.getBoundingClientRect();
        return {cx: node.cx.baseVal.value,
            insideView: box.x >= view.x && box.x + box.width <= view.x + view.width &&
                box.y >= view.y && box.y + box.height <= view.y + view.height,
            insideScreen: screen.left >= viewport.left && screen.right <= viewport.right &&
                screen.top >= viewport.top && screen.bottom <= viewport.bottom};
    })""")
    clipped = [b for b in bounds if not b["insideView"] or not b["insideScreen"]]
    assert not clipped, f"{len(clipped)} clipped markers; last marker: {bounds[-1]}"
    assert len({b["cx"] for b in bounds}) == 66
