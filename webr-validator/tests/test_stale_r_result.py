"""An R result describes the data, estimator and test it was computed for (B6 bug hunt, 2026-12-08).

The page kept the last R output (pasted or from WebR) and, on every edit of the studies, the estimator or the
test, compared the NEW browser fit with that OLD R output. Changing the test from z to Knapp-Hartung on the
example gave "Mismatch" (R never ran Knapp-Hartung), changing PM to REML on data with tau^2 = 0 gave "Match"
and a TruthCert receipt with method REML for an R run of PM, and a WebR run whose data were edited while R
was running was shown against the edited data.

Requirement: once the inputs differ from those the R result was computed for, the page shows no R values, no
Match/Mismatch verdict, and issues no receipt for it; an R answer for inputs that changed while R ran is
discarded. Driven through the page's own script (stale_r_harness.cjs, Node, no browser).
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

HARNESS = Path(__file__).resolve().parent / "stale_r_harness.cjs"
NODE = shutil.which("node")


@pytest.fixture(scope="module")
def obs():
    if NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([NODE, str(HARNESS)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_pasted_output_for_the_shown_inputs_matches(obs):
    assert obs["pasted"]["status"] == "Match", obs["pasted"]


def test_changing_the_test_clears_the_r_comparison(obs):
    o = obs["afterTest"]
    assert o["status"] not in ("Match", "Mismatch"), o
    assert "✗" not in o["compare"] and "✓" not in o["compare"], o


def test_changing_the_estimator_clears_the_r_comparison_and_the_receipt(obs):
    o = obs["afterMethod"]
    assert o["status"] not in ("Match", "Mismatch"), o
    assert "✓" not in o["compare"], o
    assert obs["certToasts"] == ["Run a comparison first."], obs["certToasts"]


def test_r_answer_for_data_edited_while_r_ran_is_discarded(obs):
    o = obs["afterRun"]
    assert o["status"] not in ("Match", "Mismatch"), o
    assert "✗" not in o["compare"] and "✓" not in o["compare"], o


# Codex review of #845
def test_studies_the_browser_cannot_fit_drop_the_old_verdict(obs):
    assert obs["beforeThrow"]["status"] == "Match"
    assert "threw" not in obs, obs.get("threw")
    o = obs["afterThrow"]
    assert o["status"] not in ("Match", "Mismatch") and o["blob"] is None, o


def test_a_receipt_is_one_snapshot(obs):
    r = obs["receipt"]
    assert r["method"] == "PM" and r["r"] is not None and r["match"] is True, r
    assert all(row["r"] is not None for row in r["rows"])


def test_removing_every_study_drops_the_old_verdict(obs):
    assert obs["beforeEmpty"]["status"] == "Match"
    assert obs["afterEmpty"]["status"] not in ("Match", "Mismatch"), obs["afterEmpty"]


# Claude API review of #845 @554fd8d4: the PM output left in the textarea must not be re-attributed to REML by a
# second click on Compare; going back to PM, the same text is valid again.
def test_recompare_of_stale_pasted_output_is_refused(obs):
    o = obs["recompareStale"]
    assert o["status"] not in ("Match", "Mismatch"), o
    assert "\u2713" not in o["compare"] and "\u2717" not in o["compare"], o
    assert obs["recompareStaleBlob"] is None, "no receipt for R output of another estimator"


def test_same_text_for_the_inputs_it_was_pasted_for_still_matches(obs):
    assert obs["recompareBack"]["status"] == "Match", obs["recompareBack"]


# Codex review of #845 @c50a4f16: fresh R output whose text happens to equal the earlier output (REML and PM with
# tau^2 = 0) is accepted once the user has pasted or edited the box after the inputs changed. Main accepts it.
def test_fresh_output_repasted_after_the_change_is_accepted(obs):
    assert obs["feSameText"] is True, "the example should print the same text for REML and PM"
    assert obs["repastedFresh"]["status"] == "Match", obs["repastedFresh"]
    b = obs["repastedFreshBlob"]
    assert b is not None and b["method"] == "REML" and b["match"] is True, b
