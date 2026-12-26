"""Behavioural test: RoB 2 overall judgement. Per the page's own text (and Sterne 2019)
any High domain makes the overall High, whatever the other domains are -- including
domains not yet judged. overall() is extracted from the page and run under node."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

INDEX = Path(__file__).resolve().parents[1] / "index.html"


def _overall(verdicts):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not available")
    text = INDEX.read_text(encoding="utf-8")
    m = re.search(r"function overall\(domainVerdicts\) \{.*?\n    \}\n", text, re.S)
    assert m, "overall() not found"
    js = m.group(0) + "\nconsole.log(JSON.stringify(overall(" + json.dumps(verdicts) + ")));"
    return json.loads(subprocess.run([node, "-e", js], capture_output=True, text=True, check=True).stdout)


def D(**kw):
    base = {"D1": "ni", "D2": "ni", "D3": "ni", "D4": "ni", "D5": "ni"}
    base.update(kw)
    return base


def test_high_domain_wins_over_unjudged_domains():
    assert _overall(D(D1="high")) == "high"


def test_high_domain_wins_over_some_and_unjudged():
    assert _overall(D(D1="high", D2="some", D3="low")) == "high"


def test_unjudged_domain_without_high_is_not_judged():
    assert _overall(D(D1="low", D2="low", D3="low", D4="low")) == "ni"
    assert _overall(D(D1="some", D2="low", D3="low", D4="low", D5="ni")) == "ni"


def test_complete_cases_unchanged():
    L = dict(D1="low", D2="low", D3="low", D4="low", D5="low")
    assert _overall(L) == "low"
    assert _overall({**L, "D3": "some"}) == "some"
    assert _overall({**L, "D3": "some", "D5": "high"}) == "high"
