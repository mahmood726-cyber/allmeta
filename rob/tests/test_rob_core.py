"""Engine + benchmark reproducibility tests.

Requirement (P39 pre-registered comparison rule): if either average Macro-F1 lies inside the
other's interval, no superiority over RobotReviewer may be claimed. An earlier version of this
file asserted the verdict "BEATS RobotReviewer" (62.6 vs 56.7), i.e. it defended the claim the
rule forbids (62.6 lies inside RobotReviewer's published 48.3-65.1). The benchmark must reproduce
its frozen numbers and its verdict must apply the rule.
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent.parent  # F:/allmeta
SPEC = ROOT / "rob" / "tests" / "rob_core_spec.mjs"
BENCH = ROOT / "benchmark" / "run_rob_benchmark.mjs"
RESULTS = ROOT / "benchmark" / "data" / "rob" / "rob-benchmark-results.json"
RR_BASE = ROOT / "benchmark" / "data" / "rob" / "robotreviewer-baseline.json"


def _node(*args):
    return subprocess.run(["node", *map(str, args)], cwd=str(ROOT),
                          capture_output=True, text=True, timeout=180)


def test_engine_unit_spec_passes():
    r = _node(SPEC)
    assert r.returncode == 0, "rob_core_spec.mjs failed:\n" + r.stdout + r.stderr


def test_benchmark_reproduces_and_applies_comparison_rule(tmp_path):
    """Re-run the benchmark from the committed (gzipped) RR subset: the averages are reproduced and
    the verdict follows the pre-registered rule (no superiority while 62.6 lies inside 56.7 +/- 8.4)."""
    out = tmp_path / "res.json"
    r = _node(BENCH, "--json", out)
    assert r.returncode == 0, r.stdout + r.stderr
    res = json.loads(out.read_text(encoding="utf-8"))
    h2h = res["head_to_head"]
    base = json.loads(RR_BASE.read_text(encoding="utf-8"))["models"]["RobotReviewer"]
    assert h2h["robotreviewer_avg"] == base["avg"]
    inside = base["avg"] - base["ci95"] <= h2h["avgMacroF1"] <= base["avg"] + base["ci95"]
    assert inside, "frozen average moved outside RobotReviewer's interval: re-examine the rule, do not edit this test"
    assert "BEATS" not in h2h["verdict"].upper()
    assert h2h["verdict"].startswith("not distinguishable"), h2h["verdict"]
    committed = json.loads(RESULTS.read_text(encoding="utf-8"))
    assert committed["head_to_head"]["verdict"] == h2h["verdict"], "committed results JSON carries a stale verdict"


def test_committed_results_match_live_run(tmp_path):
    """The committed results JSON must equal a fresh run (no stale numbers)."""
    out = tmp_path / "live.json"
    _node(BENCH, "--json", out)
    live = json.loads(out.read_text(encoding="utf-8"))
    committed = json.loads(RESULTS.read_text(encoding="utf-8"))
    assert live["head_to_head"]["avgMacroF1"] == committed["head_to_head"]["avgMacroF1"]
    assert live["head_to_head"]["perDomain"].keys() == committed["head_to_head"]["perDomain"].keys()
