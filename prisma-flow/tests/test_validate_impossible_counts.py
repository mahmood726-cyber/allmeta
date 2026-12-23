"""Behavioural test: validate() must flag numerically impossible stage counts.

validate() is extracted from the inline script and run under node, so this checks
the real function, not a copy. Skipped only if node is unavailable.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

INDEX = Path(__file__).resolve().parents[1] / "index.html"


def _run_validate(state):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not available")
    text = INDEX.read_text(encoding="utf-8")
    m = re.search(r"function validate\(s\) \{.*?\n    \}\n(?=\s*\n\s*function renderWarnings)", text, re.S)
    assert m, "validate() not found"
    full = {"db": 0, "reg": 0, "removed": 0, "screened": 0, "excludedScreen": 0, "sought": 0,
            "notRetrieved": 0, "assessed": 0, "excludedEligible": 0, "studies": 0, "reports": 0}
    full.update(state)
    js = m.group(0) + "\nconsole.log(JSON.stringify(validate(" + json.dumps(full) + ")));"
    out = subprocess.run([node, "-e", js], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def test_removed_exceeds_identified_is_flagged():
    w = _run_validate({"db": 100, "removed": 150})
    assert any("removed" in x.lower() and "exceeds" in x.lower() for x in w), w


def test_removed_exceeds_identified_flagged_even_with_zero_identified():
    w = _run_validate({"removed": 5})
    assert any("removed" in x.lower() and "exceeds" in x.lower() for x in w), w


def test_not_retrieved_exceeds_sought_is_flagged():
    w = _run_validate({"db": 100, "removed": 80, "screened": 20, "sought": 20, "notRetrieved": 30})
    assert any("not retrieved" in x.lower() and "exceeds" in x.lower() for x in w), w


def test_consistent_flow_has_no_warnings():
    w = _run_validate({"db": 100, "reg": 20, "removed": 20, "screened": 100, "excludedScreen": 60,
                       "sought": 40, "notRetrieved": 5, "assessed": 35, "excludedEligible": 10})
    assert w == []


def test_equal_boundaries_are_not_flagged():
    w = _run_validate({"db": 100, "removed": 100})
    assert not any("exceeds" in x for x in w), w
    w = _run_validate({"db": 100, "screened": 100, "sought": 10, "notRetrieved": 10})
    assert not any("exceeds" in x for x in w), w
