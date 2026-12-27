"""rmst-ma: optional per-trial horizon column. The horizon is only checked and shown; it never enters the pooling.
parse() and horizonCheck() are taken verbatim from rmst-ma/index.html and run under Node."""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

PAGE = Path(__file__).resolve().parents[1] / "index.html"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def _fn(html, name, sig):
    m = re.search(r"\n(\s*)function " + name + r"\(" + sig + r"\) \{.*?\n\1\}\n", html, re.S)
    assert m, name + " not found in rmst-ma/index.html"
    return m.group(0)


def _run(text: str):
    html = PAGE.read_text(encoding="utf-8")
    script = _fn(html, "parse", r"text(?:, rejected)?") + _fn(html, "horizonCheck", "rows") + (
        f"\nvar rej = []; var rows = parse({json.dumps(text)}, rej); var hc = horizonCheck(rows);"
        "\nconsole.log(JSON.stringify({rows: rows, rejected: rej, hc: hc}));")
    res = subprocess.run([NODE, "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=30, check=False)
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout.strip().splitlines()[-1])


HDR = "label, RMST difference, SE, horizon\n"


def test_three_column_input_unchanged_and_says_no_horizon_given():
    r = _run("A, 1.2, 0.4\nB, 0.8, 0.5")
    assert r["rows"] == [{"label": "A", "diff": 1.2, "se": 0.4, "v": 0.16000000000000003},
                         {"label": "B", "diff": 0.8, "se": 0.5, "v": 0.25}]
    assert r["hc"]["status"] == "none" and "fourth column" in r["hc"]["text"]


def test_four_columns_same_horizon_is_ok():
    r = _run(HDR + "A, 1.2, 0.4, 24\nB, 0.8, 0.5, 24")
    assert [x["horizon"] for x in r["rows"]] == [24, 24]
    assert r["hc"]["status"] == "same" and "24" in r["hc"]["text"]


def test_differing_horizons_warn_and_name_trials():
    r = _run(HDR + "A, 1.2, 0.4, 24\nB, 0.8, 0.5, 36\nC, 1, 0.3, 36")
    hc = r["hc"]
    assert hc["status"] == "differ" and "24 (A)" in hc["text"] and "36 (B, C)" in hc["text"]
    assert "do not change" in hc["text"]


def test_missing_horizon_warns():
    r = _run(HDR + "A, 1.2, 0.4, 24\nB, 0.8, 0.5,\nC, 1, 0.3")
    assert r["hc"]["status"] == "missing" and "B, C" in r["hc"]["text"]
    assert len(r["rows"]) == 3


def test_bad_horizon_refuses_row():
    r = _run(HDR + "A, 1.2, 0.4, 24\nB, 0.8, 0.5, -3\nC, 1, 0.3, abc")
    assert len(r["rows"]) == 1 and len(r["rejected"]) == 2


def test_horizon_does_not_change_row_numbers():
    a = _run("A, 1.2, 0.4\nB, 0.8, 0.5")["rows"]
    b = _run(HDR + "A, 1.2, 0.4, 24\nB, 0.8, 0.5, 36")["rows"]
    assert [(x["label"], x["diff"], x["se"], x["v"]) for x in a] == [(x["label"], x["diff"], x["se"], x["v"]) for x in b]


def test_quoted_label_with_comma_in_four_column_mode():
    r = _run(HDR + '"Smith, 2019", 1.2, 0.4, 12\nB, 0.8, 0.5, 12')
    assert r["rows"][0]["label"] == "Smith, 2019" and r["rows"][0]["horizon"] == 12


def test_old_horizon_in_front_still_refused_without_header():
    assert _run("A, 12, 1.2, 0.4\nB, 12, 0.8, 0.5\nC, 12, 2.1, 0.6")["rows"] == []
