"""A study label with a backslash does not break the generated R script (break-test round two, design-living lane).

rScript() escaped a double quote in a study label but not the backslash, so the label  Smith\\  was written as
"Smith\\"  in R, where the backslash escapes the closing quote: the string never ends and the downloaded
script (and the in-page WebR run, which uses the same text) fails with a parse error.

Requirement: backslash and double quote in a label are both escaped, so the slab vector is valid R.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

HARNESS = Path(__file__).resolve().parent / "parse_rows_harness.cjs"
NODE = shutil.which("node")
CASES = {"bs": 'Smith\\, -0.3, 0.1\nC:\\data\\B, -0.2, 0.2\nQ "x", 0.1, 0.3'}


def test_backslash_and_quote_in_a_label_are_escaped_for_r():
    if NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([NODE, str(HARNESS), json.dumps(CASES)], capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    script = json.loads(r.stdout)["bs"]["script"]
    line = [l for l in script.split("\n") if l.startswith("slab")][0]
    assert line == 'slab <- c("Smith\\\\", "C:\\\\data\\\\B", "Q \\"x\\"")', line
