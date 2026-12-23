"""Mobile layout: effect-size-converter must not scroll horizontally at a 390 px viewport.

Root cause being pinned: the main grid collapses to one column at narrow widths, and a grid item (``.panel``) has
``min-width: auto``, so a wide child (table, textarea, SVG, export widget) widens the whole column past the viewport.
``.panel`` needs ``min-width: 0`` and its own horizontal scroll (``overflow-x: auto``).
"""
import os
import re
from pathlib import Path

import pytest

INDEX = Path(__file__).parent.parent / "index.html"
RUN = "#btn-convert"  # selector of the run button ("" = analysis runs on load)


def _panel_rule(html):
    m = re.search(r"(?m)^\s*\.panel\s*\{([^}]*)\}", html)
    assert m, ".panel rule not found"
    return m.group(1)


def test_panel_can_shrink_and_scroll_in_a_one_column_grid():
    rule = _panel_rule(INDEX.read_text(encoding="utf-8"))
    assert re.search(r"min-width\s*:\s*0\b", rule), ".panel needs min-width: 0 (grid item default is min-width: auto)"
    assert re.search(r"overflow-x\s*:\s*auto", rule), ".panel needs overflow-x: auto so wide tables scroll inside it"


def test_no_horizontal_page_scroll_at_390px():
    sync_api = pytest.importorskip("playwright.sync_api")
    with sync_api.sync_playwright() as p:
        try:
            exe = os.environ.get("ALM_CHROMIUM")
            browser = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        except Exception as e:  # browser binaries not installed in this environment
            pytest.skip("chromium not available: %s" % e)
        try:
            page = browser.new_page(viewport={"width": 390, "height": 800})
            page.goto(INDEX.resolve().as_uri(), timeout=120000)
            page.wait_for_timeout(300)
            if RUN:
                page.click(RUN)
                page.wait_for_timeout(400)
            width = page.evaluate("document.documentElement.scrollWidth")
            assert width <= 391, "page scrolls horizontally at 390 px: scrollWidth = %d" % width
        finally:
            browser.close()
