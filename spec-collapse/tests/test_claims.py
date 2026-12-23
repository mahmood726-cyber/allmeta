"""The page and its hub card must not quote the 473-review corpus figure (it predates the
trim-and-fill correction and was not re-run) or call the mixture interval calibrated."""
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
INDEX = HERE.parent / "index.html"
PROJECTS = HERE.parent.parent / "hub" / "projects.js"


def _page():
    return INDEX.read_text(encoding="utf-8")


def _hub_entry():
    js = PROJECTS.read_text(encoding="utf-8")
    m = re.search(r'name: "Spec-collapse",.*?\n  \}', js, re.S)
    assert m, "Spec-collapse entry not found in hub/projects.js"
    return m.group(0)


def test_no_unrerun_corpus_figure_on_page_or_hub():
    for text in (_page(), _hub_entry()):
        assert "473" not in text, "the 473-review corpus figure is pre-fix and was not re-run"
        assert "55%" not in text


def test_no_check_count_without_a_source_in_the_repo():
    """"31,262 of 31,262 checks" is the total of the P64 archive's own recapture (body of PR #508).
    That archive is not in this repository and the page has changed since, so the count cannot be
    checked here and is not quoted."""
    for text in (_page(), _hub_entry()):
        assert "31,262" not in text
        assert "180 simulated datasets" not in text


def test_wl_not_described_as_calibrated():
    for text in (_page(), _hub_entry()):
        assert "coverage-calibrated" not in text


def test_coverage_claims_stay_off_the_page():
    page = _page()
    assert "94–99% coverage" not in page
    assert "does not guarantee interval width or coverage" in page
