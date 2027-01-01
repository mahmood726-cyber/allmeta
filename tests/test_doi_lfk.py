"""Tests for shared/doi-lfk.js — Doi plot and LFK estimability."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MODULE = ROOT / "shared" / "doi-lfk.js"

NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def _run_node(script: str) -> object:
    result = subprocess.run(
        [NODE, "-e", script],
        capture_output=True, text=True, timeout=30, check=False, cwd=str(ROOT),
    )
    if result.returncode != 0:
        raise AssertionError(
            f"node exited {result.returncode}\nSTDOUT:\n{result.stdout}\nSTDERR:\n{result.stderr}"
        )
    lines = [ln for ln in result.stdout.strip().splitlines() if ln.strip()]
    assert lines, f"node printed nothing.\nSTDERR:\n{result.stderr}"
    return json.loads(lines[-1])


def _reference_lfk():
    # Independent direct calculation using Python's normal quantile function.
    from statistics import NormalDist

    effects, weights = [-1, 0, 1], [100, 100, 100]
    total = sum(weights)
    z = [NormalDist().inv_cdf((sum(weights[:i]) + w / 2 - 0.5) / total)
         for i, w in enumerate(weights)]
    center = effects[min(range(3), key=lambda i: abs(z[i]))]
    slope = (max(z) - min(z)) / (max(effects) - min(effects))
    return 5 / (2 * len(effects)) * sum(
        zi + slope * (effect - center) for effect, zi in zip(effects, z))


@pytest.mark.parametrize("effects,ses", [
    ("[]", "[]"),
    ("[0]", "[1]"),
    ("[0,1]", "[1,1]"),
    ("[-1,0,1]", "[1,0,1]"),
    ("[-1,0,1]", "[1,-1,1]"),
    ("[-1,0,1]", "[1,NaN,1]"),
    ("[-1,0,1]", "[1,Infinity,1]"),
    ("[-1,0,1]", "[1,1]"),
    ("[-1,NaN,1]", "[1,1,1]"),
    ("[-1,0,1]", "[1e308,1,1]"),
])
def test_non_estimable_lfk_is_not_classified(effects, ses):
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify({{
          invalid: M.lfk({effects}, {ses}),
          valid: M.lfk([-1,0,1], [1,1,1])
        }}));
    """)
    assert out["valid"]["lfk"] == pytest.approx(_reference_lfk(), abs=1e-6)
    assert out["invalid"]["lfk"] is None
    assert "not estimable" in out["invalid"]["interpretation"].lower()


def test_equal_effects_preserves_degenerate_convention():
    effects = [2, 2, 2]
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify(M.lfk({json.dumps(effects)}, [1,2,3])));
    """)
    # Zero effect spread uses the existing zero-asymmetry convention.
    expected_spread = max(effects) - min(effects)
    assert out["lfk"] == expected_spread == 0
    assert out["interpretation"] == "no asymmetry (degenerate: all effects equal)"
