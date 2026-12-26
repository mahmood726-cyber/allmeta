"""A decimal-comma row is named, not read as two numbers (break-test round two, design-living lane).

parseStudies() splits a row on commas, so "Trial A, 0,74, 0,11" (effect 0,74 and SE 0,11 written with decimal
commas) became the fields [Trial A, 0, 74, 0, 11]: effect 0, SE 11. Both are whole finite numbers, so no warning
appeared, and the browser fit and the generated R script pooled effect 0 with SE 11 and reported "Match".

Requirement: a row holding a number written with a decimal comma (digits, one comma, digits, set off by white
space or the line start) is excluded with a warning naming its line and the decimal comma; ordinary rows,
including labels with a comma and tight "A,1,2" rows, are unchanged.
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
    "both_comma": "Trial A, 0,74, 0,11" + REST,
    "se_comma_second": "Trial A, -0.22, 0.11\nTrial B, -0,31, 0,14\nTrial C, 0.04, 0.19",
    "tab_comma": "Trial A\t0,74\t0,11" + REST,
    "dot_ok": "Trial A, 0.74, 0.11" + REST,
    "label_comma_ok": "Smith, 2010, 0.74, 0.11" + REST,
    "bare_tight": "0,74,0,11" + REST,
    "space_before": "Trial A 0,74, 0,11" + REST,
    "tight_ok": "A,0.74,0.11" + REST,
}


@pytest.fixture(scope="module")
def obs():
    if NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([NODE, str(HARNESS), json.dumps(CASES)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


@pytest.mark.parametrize("case,line,yi", [("both_comma", 1, "-0.31, 0.04"), ("se_comma_second", 2, "-0.22, 0.04"),
                                          ("tab_comma", 1, "-0.31, 0.04"), ("bare_tight", 1, "-0.31, 0.04"),
                                          ("space_before", 1, "-0.31, 0.04")])
def test_a_decimal_comma_row_is_named_and_left_out(obs, case, line, yi):
    o = obs[case]
    assert "Line %d:" % line in o["warnings"] and "decimal comma" in o["warnings"], o
    assert o["yi"] == yi, o


@pytest.mark.parametrize("case", ["dot_ok", "label_comma_ok", "tight_ok"])
def test_ordinary_rows_are_unchanged(obs, case):
    o = obs[case]
    assert o["warnings"] == "", o
    assert o["yi"] == "0.74, -0.31, 0.04", o


# A tight row whose label ends in a number ("Smith 2010") or is a number is not a decimal comma: effect 2, SE 0.5.
@pytest.mark.parametrize("row", ["Smith 2010,2,0.5", "Trial 1,2,0.5", "1,2,0.5"])
def test_a_label_ending_in_a_number_is_kept(row):
    if NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([NODE, str(HARNESS), json.dumps({"x": row + REST})], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    o = json.loads(r.stdout)["x"]
    assert o["warnings"] == "" and o["yi"] == "2, -0.31, 0.04", o
