"""Behavioural test: the per-section 'done/total' label must not round a half credit up.
One Partial item is worth 0.5; the label used Math.round(done), which turned 0.5 into
'1/1' (reads as complete) while the bar showed 50%. sectionDoneLabel() is extracted
from the page and run under node."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

INDEX = Path(__file__).resolve().parents[1] / "index.html"


def _label(done):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not available")
    text = INDEX.read_text(encoding="utf-8")
    m = re.search(r"function sectionDoneLabel\(done\) \{.*?\n    \}\n", text, re.S)
    assert m, "sectionDoneLabel() not found (label must be a named, testable function)"
    js = m.group(0) + "\nconsole.log(JSON.stringify(sectionDoneLabel(" + json.dumps(done) + ")));"
    return json.loads(subprocess.run([node, "-e", js], capture_output=True, text=True, check=True).stdout)


def test_half_credit_is_not_rounded_up():
    assert _label(0.5) == "0.5"
    assert _label(1.5) == "1.5"


def test_whole_numbers_unchanged():
    assert _label(0) == "0"
    assert _label(3) == "3"
