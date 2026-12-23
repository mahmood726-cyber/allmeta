"""Cross-page contract: the heterogeneity word Paper Studio writes for an I-squared is the word analyse-my-data uses.

Paper Studio banded I2 as low < 25 < moderate < 75 <= high while analyse-my-data (same flagship path, same data) says
low < 30, moderate < 60, substantial < 75, considerable. So the same I2 of 27% read "moderate" in the paper and "low" on
the analysis page, 66% read "moderate" vs "substantial", and 80% "high" vs "considerable". Both expressions are read from
the page sources and evaluated, so neither can drift on its own.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
PAPER = (ROOT / "paper" / "assets" / "js" / "paper-studio.js").read_text(encoding="utf-8")
ADMD = (ROOT / "shared" / "analyse-my-data.js").read_text(encoding="utf-8")
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")

GRID = [0, 12, 24.9, 25, 27, 29.9, 30, 45, 59.9, 60, 66, 74.9, 75, 80, 95, 100]


def _expr(src, name, needle):
    m = re.search(r"(?:var\s+)?" + name + r"\s*=\s*(" + needle + r"[^;]*);", src)
    assert m, (name, needle)
    return m.group(1)


def _words(expr, var):
    script = "const f = (%s) => (%s); console.log(JSON.stringify(%s.map(f)));" % (var, expr, json.dumps(GRID))
    out = subprocess.run([NODE, "-e", script], capture_output=True, text=True, timeout=30, check=True)
    return json.loads(out.stdout.strip().splitlines()[-1])


def test_paper_and_analyse_my_data_use_the_same_bands_and_words():
    paper = _words(_expr(PAPER, "level", r"i2n < "), "i2n")
    admd = _words(_expr(ADMD, "band", r"i2 < "), "i2")
    assert paper == admd, list(zip(GRID, paper, admd))


def test_the_bands_are_not_empty():
    paper = _words(_expr(PAPER, "level", r"i2n < "), "i2n")
    assert set(paper) == {"low", "moderate", "substantial", "considerable"}
