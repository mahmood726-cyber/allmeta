"""nma-survival-nph in a real browser: the continuity-correction note beside the result (#2193).
Skipped when playwright (python) or a browser is missing."""
from __future__ import annotations

from pathlib import Path

import pytest

sync_api = pytest.importorskip("playwright.sync_api")
PAGE = (Path(__file__).resolve().parents[1] / "index.html").as_uri()
ZERO = "s1, A, 1, 40, 1000\ns1, B, 1, 0, 1000\ns2, A, 1, 45, 900\ns2, C, 1, 20, 900\ns3, B, 1, 28, 850\ns3, C, 1, 22, 800"


@pytest.fixture(scope="module")
def page():
    with sync_api.sync_playwright() as p:
        try:
            b = p.chromium.launch()
        except Exception as e:  # no browser installed
            pytest.skip(str(e))
        pg = b.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(PAGE)
        pg.errs = errs
        yield pg
        b.close()


def note(pg):
    return pg.text_content("#cc-note")


def test_default_is_r_rule_and_note_names_the_difference(page):
    t = note(page)
    assert "no arm had a zero count, so nothing was added" in t and "by up to" in t
    assert page.input_value("#cc-to") == "only0" and not page.is_hidden("#cc-note")
    page.select_option("#cc-to", "all")
    page.click("#run")
    assert "added to every arm of all 6 study-intervals" in note(page)
    page.select_option("#cc-to", "only0")


def test_only0_with_a_zero_count_and_edit_clears_note(page):
    page.fill("#data", ZERO)
    assert page.is_hidden("#cc-note")            # edit: results and note are stale and removed
    page.select_option("#cc-to", "only0")
    page.click("#run")
    assert "only in the 1 of 3 study-intervals with a zero count (R meta default)" in note(page)


def test_random_effects_choice_is_passed_to_the_difference(page):
    page.select_option("#model", "re")
    page.click("#run")
    assert "by up to" in note(page)
    assert page.errs == []
