"""A comparison with R quantities missing or not numbers is not a Match (B6 bug hunt, 2026-12-08).

compare() skipped every quantity the R output did not give (shown as a dash) and still reported "Match" and
match: true in the receipt: pasting only "estimate=..." checked one of seven numbers and said Match, and an R
value printed as NA, NaN or Inf (which the parser could not read) was skipped the same way, so R failing to
compute the SE or a CI bound was reported as agreement.

Requirement: "Match" only when all seven quantities were read from R and agree. A quantity R did not give is
named and the verdict is not Match; an R value of NA/NaN/Inf is read as such and is not a match for a finite
browser value. Driven through the page's own script (incomplete_r_harness.cjs, Node, no browser).
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

HARNESS = Path(__file__).resolve().parent / "incomplete_r_harness.cjs"
NODE = shutil.which("node")
CASES = [{"name": "full"}, {"name": "estimate_only", "drop": ["se", "ci_lb", "ci_ub", "tau2", "I2", "QE"]},
         {"name": "estimate_only_no_pi", "drop": ["se", "ci_lb", "ci_ub", "tau2", "I2", "QE", "pi_lb", "pi_ub"]},
         {"name": "no_pi", "drop": ["pi_lb", "pi_ub"]}, {"name": "no_pi_wrong_se", "drop": ["pi_lb", "pi_ub"], "replace": {"se": "9"}},
         {"name": "no_qe", "drop": ["QE"]}, {"name": "se_na", "replace": {"se": "NA"}},
         {"name": "ci_nan", "replace": {"ci_lb": "NaN"}}, {"name": "ub_inf", "replace": {"ci_ub": "Inf"}},
         # Codex review of #843: a decimal comma, another quantity's name, and a second, different value
         {"name": "comma", "replace": {"tau2": "0,9"}}, {"name": "other", "rename": {"estimate": "other_estimate"}},
         {"name": "two_se", "append": "se=NA\n"}, {"name": "repeated", "append": "QE=%QE%\n"},
         # Codex second pass: a dotted name ending in se / QE is a different statistic, not the missing one
         {"name": "robust_se", "rename": {"se": "robust.se"}}, {"name": "residual_qe", "rename": {"QE": "residual.QE"}}]


@pytest.fixture(scope="module")
def obs():
    if NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([NODE, str(HARNESS), json.dumps(CASES)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_complete_output_matches(obs):
    assert obs["full"]["status"] == "Match", obs["full"]


@pytest.mark.parametrize("case", ["estimate_only", "no_qe", "robust_se", "residual_qe"])
def test_missing_quantities_are_not_a_match(obs, case):
    o = obs[case]
    assert o["status"] != "Match", o
    assert "not in the R output" in o["compare"], o


@pytest.mark.parametrize("case", ["se_na", "ci_nan", "ub_inf"])
def test_non_finite_r_value_is_not_a_match(obs, case):
    assert obs[case]["status"] == "Mismatch", obs[case]


@pytest.mark.parametrize("case", ["comma", "other", "two_se"])
def test_an_ambiguous_quantity_is_not_a_match(obs, case):
    assert obs[case]["status"] != "Match", obs[case]


def test_the_same_value_given_twice_is_still_a_match(obs):
    assert obs["repeated"]["status"] == "Match", obs["repeated"]


# Output that lacks quantities and agrees on every one it gives is incomplete, not a disagreement with R. The default
# model has a prediction interval, so output cut short lacks pi.lb / pi.ub too; that turned the verdict to "Mismatch".
@pytest.mark.parametrize("case,lacks", [("estimate_only", "QE"), ("estimate_only_no_pi", "pi_lb"), ("no_pi", "pi_lb, pi_ub")])
def test_output_that_only_lacks_quantities_is_called_incomplete(obs, case, lacks):
    assert obs[case]["status"].startswith("Incomplete") and lacks in obs[case]["status"], obs[case]


def test_a_wrong_value_is_a_mismatch_even_when_the_interval_is_missing(obs):
    assert obs["no_pi_wrong_se"]["status"] == "Mismatch", obs["no_pi_wrong_se"]
