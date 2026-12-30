"""Workflow pages: the advice matches its cited source, and names features the linked page has."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def text(name):
    t = (ROOT / "workflow" / name / "index.html").read_text(encoding="utf-8")
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", t))


def hrefs(name):
    t = (ROOT / "workflow" / name / "index.html").read_text(encoding="utf-8")
    return re.findall(r'href="([^"]+)"', t)


def test_rapid_review_screening_matches_garritty_r14_r15():
    # Garritty 2021 (doi 10.1016/j.jclinepi.2020.10.007) Table 1: dual-screen >=20%,
    # then a second reviewer screens ALL exclusions, at abstract and at full text.
    t = text("rapid-review")
    assert "sample of excluded" not in t
    assert "remains required" not in t
    assert "a second reviewer screens all the records that were excluded" in t
    assert "CENTRAL, MEDLINE and Embase" in t


def test_dta_page_does_not_recommend_a_filter_or_missing_features():
    t = text("diagnostic-test-accuracy")
    assert "DTA-specific filters" not in t
    assert "4 domains × 2" not in t
    pico = (ROOT / "pico" / "index.html").read_text(encoding="utf-8")
    if "PIRD" not in pico:
        assert "PICO / PIRD Formulator" not in t
    sof = (ROOT / "grade-sof" / "index.html").read_text(encoding="utf-8")
    if "ensitivity and specificity" not in sof:
        assert "no rows for sensitivity or specificity" in t


def test_nma_page_connectedness_and_no_invented_quotation():
    t = text("network-meta-analysis")
    assert "per loop closure" not in t
    assert "Always test consistency before interpreting" not in t
    for page in ("transitivity", "prisma-nma"):
        assert f"../../{page}/index.html" in hrefs("network-meta-analysis")


def test_prognostic_page_starting_level_and_filters():
    # Foroutan 2020 has no phases; Huguet 2013 Table 4: phase 2/3 high, phase 1 moderate.
    t = text("prognostic-review")
    assert "phase-1/2 prognostic studies" not in t
    assert "Wong 2003 for prognostic factors" not in t
    assert "../../prediction-model-ma/index.html" in hrefs("prognostic-review")


def test_systematic_review_page_does_not_allow_unchecked_single_screening():
    # Garritty 2021, 3.3.4: single-reviewer screening is not recommended for rapid reviews.
    t = text("systematic-review")
    assert "one is acceptable" not in t
    assert "a second reviewer checking every exclusion" in t
