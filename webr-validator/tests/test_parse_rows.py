"""Every study row is analysed or named in a warning (B6 bug hunt, 2026-12-08).

parseStudies() dropped, without any warning, a row among the first three lines whose effect or SE was not a
number, on the assumption that it was a header: "Trial A, NA, 0.11" as the first study simply disappeared, and
both the browser fit and the generated R script then pooled k - 1 studies, so a "Match" validated a different
dataset from the one the user (or the sending app) had. parseFloat() also read "-0.22x" as -0.22 and "0.1.5"
as 0.1 without a warning.

Requirement: only a header line (the first data line, with neither of its last two fields a number) is skipped
silently; any other row whose effect or SE is not a complete finite number is excluded with a warning naming
its line, and a value with trailing text is not truncated into a number.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

HARNESS = Path(__file__).resolve().parent / "parse_rows_harness.cjs"
NODE = shutil.which("node")
REST = "\nTrial B, -0.31, 0.14\nTrial C, 0.04, 0.19"
CASES = {
    "header": "study, yi, sei\nTrial A, -0.22, 0.11" + REST,
    "na_first": "Trial A, NA, 0.11" + REST,
    "na_se_second": "Trial A, -0.22, 0.11\nTrial B, -0.31, n/a\nTrial C, 0.04, 0.19",
    "header_then_na": "study, yi, sei\nTrial A, NA, 0.11" + REST,
    "trailing_text": "Trial A, -0.22x, 0.11" + REST,
    "two_points": "Trial A, -0.22, 0.1.5" + REST,
    # Codex/agy review of #844: missing values are not a header, even on the first data line (after comments/blanks).
    "both_na_first": "# comment\n\n# comment\nTrial A, NA, NA" + REST,
    "both_empty_first": "Trial A, , " + REST,
    "both_nan_first": "Trial A, NaN, NaN" + REST,
    "both_slash_first": "Trial A, NA, n/a" + REST,
    "both_dot_first": "Trial A, ., ." + REST,
    "both_dash_first": "Trial A, -, -" + REST,
    # Codex review of #844: only named columns are a header.
    "bad_se_first": "# comment\n# comment\n# comment\nTrial A, -2.2e-1, oops" + REST,
    "both_trailing_first": "Trial A, -0.22x, 0.11x" + REST,
    "header_te": "label,TE,seTE\nTrial A, -0.22, 0.11" + REST,
    "header_words": "Study, Effect size, Standard error\nTrial A, -0.22, 0.11" + REST,
    "header_est": "study, estimate, se\nTrial A, -0.22, 0.11" + REST,
    "header_effect_se": "Study, log OR, SE(log OR)\nTrial A, -0.22, 0.11" + REST,
}


@pytest.fixture(scope="module")
def obs():
    if NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([NODE, str(HARNESS), json.dumps(CASES)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_a_header_line_is_skipped_quietly(obs):
    assert obs["header"]["warnings"] == "", obs["header"]
    assert obs["header"]["yi"] == "-0.22, -0.31, 0.04", obs["header"]


@pytest.mark.parametrize("case", ["header_effect_se", "header_te", "header_words", "header_est"])
def test_a_header_with_named_columns_is_skipped_quietly(obs, case):
    assert obs[case]["warnings"] == "", obs[case]
    assert obs[case]["yi"] == "-0.22, -0.31, 0.04", obs[case]


@pytest.mark.parametrize("case,line", [("both_na_first", 4), ("bad_se_first", 4), ("both_trailing_first", 1), ("both_empty_first", 1), ("both_nan_first", 1),
                                       ("both_slash_first", 1), ("both_dot_first", 1), ("both_dash_first", 1)])
def test_a_first_row_of_missing_values_is_named_not_taken_as_a_header(obs, case, line):
    o = obs[case]
    assert "Line %d:" % line in o["warnings"], o
    assert o["yi"] == "-0.31, 0.04", o


@pytest.mark.parametrize("case,line", [("na_first", 1), ("na_se_second", 2), ("header_then_na", 2),
                                       ("trailing_text", 1), ("two_points", 1)])
def test_a_study_row_that_is_not_numbers_is_named(obs, case, line):
    o = obs[case]
    assert "Line %d:" % line in o["warnings"], o
    assert "-0.22" not in (o["yi"] or "") or case == "na_se_second", o
