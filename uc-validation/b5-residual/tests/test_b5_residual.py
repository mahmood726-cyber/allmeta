"""Checks on the stored R-comparison output of uc-validation/b5-residual.

A claim passes when the page and R agree within the tolerance written beside it. The disagreements below are the
ONLY ones allowed, each with its reason; any other disagreement fails the test, and an allowed disagreement that
starts to agree also fails (so the list cannot rot). The IPD-Meta-Pro feature bundle is an xfail(strict): it states the
requirement (the per-study RMST difference reaches the bundle) and fails loudly when the page is fixed.
"""
import json
import pathlib

import pytest

OUT = pathlib.Path(__file__).resolve().parent.parent / "out"
CLAIMS = json.loads((OUT / "b5_residual_claims.json").read_text(encoding="utf-8"))["claims"]

ALLOWED_DISAGREEMENTS = {
    # the page shows an interpolated median; survival::survfit reports the first time S <= 0.5 (definition differs)
    "median shown by page vs survfit median": "page interpolates within the KM step, survfit does not",
    # metafor's PM stops at its own root-finding tolerance; the page equals the k = 2 closed form to 1e-12
    "PM 95% PI": "metafor PM tau2 is 5.6e-7 below the exact value; page equals the closed form",
}


def _allowed(claim):
    return any(key in claim["claim"] for key in ALLOWED_DISAGREEMENTS)


def test_there_are_claims_from_every_part():
    parts = {c["part"].split(":")[0] for c in CLAIMS}
    assert {"IPD-Meta-Pro", "rmst-ma", "chain", "registry", "nma", "surrogate"} <= parts


def test_every_claim_has_a_numeric_page_and_r_value():
    bad = [c["claim"] for c in CLAIMS if c["page"] is None or c["R"] is None]
    assert not bad, bad


@pytest.mark.parametrize("claim", [c for c in CLAIMS if not _allowed(c)], ids=lambda c: f'{c["part"]}|{c["claim"]}')
def test_page_equals_r_within_tolerance(claim):
    assert abs(claim["page"] - claim["R"]) <= claim["tol"], (claim["page"], claim["R"], claim["tol"], claim["R_source"])
    assert claim["agree"] is True


@pytest.mark.parametrize("claim", [c for c in CLAIMS if _allowed(c)], ids=lambda c: f'{c["part"]}|{c["claim"]}')
def test_listed_disagreement_is_still_a_disagreement(claim):
    assert claim["agree"] is False, "this listed disagreement now agrees: remove it from ALLOWED_DISAGREEMENTS"


@pytest.mark.xfail(strict=True, reason="IPD-Meta-Pro buildValidatedSurvivalFeatureBundle reads compareRMST().seDiff, which does not exist (the field is .se): rmst_diff never reaches the bundle")
def test_bundle_carries_the_per_study_rmst_difference():
    bundle = json.loads((OUT / "page_ipdmeta_bundle.json").read_text(encoding="utf-8"))
    assert all("rmst_diff" in s for s in bundle["studies"])
