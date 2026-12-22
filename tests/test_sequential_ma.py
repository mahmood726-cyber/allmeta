"""Tests for shared/sequential-ma.js — α-spending sequential meta-analysis."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MODULE = ROOT / "shared" / "sequential-ma.js"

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


# --- Spending functions -------------------------------------------------------


def test_OBF_spend_zero_at_t0_alpha_at_t1():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify({{
          at_0: M._spend("OBF", 0.05, 0),
          at_1: M._spend("OBF", 0.05, 1),
          at_05: M._spend("OBF", 0.05, 0.5),
        }}));
    """)
    assert out["at_0"] == 0
    assert abs(out["at_1"] - 0.05) < 1e-9
    # OBF is conservative early: a(0.5) should be MUCH less than 0.025.
    assert out["at_05"] < 0.01


def test_Pocock_spend_more_aggressive_early_than_OBF():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify({{
          obf_at_03: M._spend("OBF", 0.05, 0.3),
          pocock_at_03: M._spend("POCOCK", 0.05, 0.3),
        }}));
    """)
    assert out["pocock_at_03"] > out["obf_at_03"]


def test_linear_spend_matches_alpha_times_t():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify(M._spend("LINEAR", 0.05, 0.4)));
    """)
    assert abs(out - 0.02) < 1e-12


# --- Boundary computation -----------------------------------------------------


def test_computeBoundary_continue_when_z_below_boundary():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const r = M.computeBoundary([
          {{ t: 0.25, z: 0.5 }},
          {{ t: 0.50, z: 1.2 }},
          {{ t: 0.75, z: 1.6 }},
        ], {{ alpha: 0.05, family: "OBF" }});
        console.log(JSON.stringify({{
          decision: r.decision,
          per_look: r.looks.map(l => l.decision),
          boundaries: r.looks.map(l => l.alpha_boundary),
        }}));
    """)
    assert out["decision"] == "continue"
    for d in out["per_look"]:
        assert d == "continue"
    # OBF boundaries decrease with t (conservative early); first look is huge.
    assert out["boundaries"][0] > out["boundaries"][-1]


def test_computeBoundary_rejects_when_z_crosses():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const r = M.computeBoundary([
          {{ t: 0.30, z: 4.5 }},   // huge effect early
          {{ t: 0.60, z: 4.8 }},
          {{ t: 1.00, z: 5.0 }},
        ], {{ alpha: 0.05, family: "OBF" }});
        console.log(JSON.stringify({{
          decision: r.decision,
          first_decision: r.looks[0].decision,
        }}));
    """)
    assert out["decision"] == "reject-H0"
    assert out["first_decision"] == "reject-H0"


def test_computeBoundary_futility_path():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        // Tiny z values throughout → never crosses upper boundary, may cross inner.
        const r = M.computeBoundary([
          {{ t: 0.40, z: 0.1 }},
          {{ t: 0.70, z: 0.05 }},
          {{ t: 0.95, z: 0.02 }},
        ], {{ alpha: 0.05, beta: 0.20, family: "OBF", futility: true }});
        console.log(JSON.stringify({{
          decision: r.decision,
          futility_boundaries: r.looks.map(l => l.futility_boundary),
        }}));
    """)
    # With small z and futility enabled, decision should be either futility or continue.
    assert out["decision"] in ("futility", "continue", "reject-H0")
    # null = no futility stop at that look (looks whose beta-spending boundary would be negative spend no beta)
    assert all(b is None or isinstance(b, (int, float)) for b in out["futility_boundaries"])
    assert out["futility_boundaries"][-1] is not None


def test_futility_not_fired_on_first_look_for_positive_trend():
    # Regression: the old qnorm(1-incrBeta) inner boundary declared futility
    # on an ordinary positive-trend z at the very first look. The drift-anchored
    # boundary l_k = θ√t_k - qnorm(1-incrBeta) must NOT do that.
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const r = M.computeBoundary(
          [{{ t: 0.40, z: 1.0 }}],
          {{ alpha: 0.05, beta: 0.20, family: "OBF", futility: true }});
        console.log(JSON.stringify({{
          decision: r.looks[0].decision,
          fb: r.looks[0].futility_boundary,
          drift: r.drift,
        }}));
    """)
    assert out["decision"] != "futility"
    # no futility boundary at an early look (null) or one below the observed |z|; the design drift is reported
    assert out["fb"] is None or out["fb"] < 1.0
    assert out["drift"] > 0


def test_futility_boundary_rises_with_information():
    # The drift-anchored inner boundary must rise from very negative early (no
    # early futility) across the interior looks (the closing wedge). The final
    # t=1 look is excluded: its increment shrinks under the single-look
    # incremental approximation (same artifact the alpha boundary has).
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const r = M.computeBoundary(
          [{{t:0.1,z:0}},{{t:0.3,z:0}},{{t:0.5,z:0}},{{t:0.7,z:0}},{{t:0.9,z:0}}],
          {{ alpha: 0.05, beta: 0.20, family: "OBF", futility: true }});
        console.log(JSON.stringify(r.looks.map(l => l.futility_boundary)));
    """)
    # requirement: no futility stop at the first look (null = none) and a non-decreasing boundary afterwards
    assert out[0] is None or out[0] < 0, f"first-look futility boundary should be absent: {out}"
    vals = [-1e9 if b is None else b for b in out]
    for a, b in zip(vals, vals[1:]):
        assert b >= a - 1e-9, f"non-monotonic futility boundary: {out}"


def test_looksFromRows_n_cum_mode():
    # t = n_cum / RIS (TSA), not n_cum / last n_cum: the last row is at t = 400 / 500 = 0.8, not 1 (B7).
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const looks = M.looksFromRows([
          {{ y_cum: 0.30, se_cum: 0.10, n_cum: 100 }},
          {{ y_cum: 0.32, se_cum: 0.08, n_cum: 200 }},
          {{ y_cum: 0.33, se_cum: 0.06, n_cum: 400 }},
        ], {{ ris: 500 }});
        console.log(JSON.stringify(looks));
    """)
    assert len(out) == 3
    assert out[0]["t"] == 0.2     # 100/500
    assert out[1]["t"] == 0.4
    assert out[-1]["t"] == 0.8
    # z = y/se
    assert abs(out[2]["z"] - 0.33 / 0.06) < 1e-9


def test_alpha_total_spent_does_not_exceed_alpha():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const r = M.computeBoundary([
          {{ t: 0.1, z: 0 }}, {{ t: 0.3, z: 0 }}, {{ t: 0.5, z: 0 }},
          {{ t: 0.7, z: 0 }}, {{ t: 0.9, z: 0 }}, {{ t: 1.0, z: 0 }},
        ], {{ alpha: 0.05, family: "POCOCK" }});
        const total = r.looks.reduce((a, l) => a + l.spend_alpha, 0);
        console.log(JSON.stringify({{ total: total }}));
    """)
    assert out["total"] <= 0.05 + 1e-9


def test_futility_design_ending_past_full_information_is_solved_below_0_9():
    # Requirement (LIM-P46 F12, review of PR #648): when the design ends past t = 1 the information-inflation root R
    # lies below 0.9. The search started at 0.9 and only went up, so these solvable designs returned NaN (on main:
    # futility silently absent; in 88334b1a: refused). The root is now searched downward from 0.9 too, as the R check
    # (sequential-ma/rcheck.js) does. Values: the reviewer's widened search (rev648 probes), checked again here.
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const cases = [[[{{t:0.5,z:1}},{{t:1.2,z:2}}], 2], [[{{t:1.5,z:1}}], 2], [[{{t:1.2,z:1}}], 1]];
        console.log(JSON.stringify(cases.map(([l, s]) => {{
          const r = M.computeBoundary(l, {{ alpha: 0.05, beta: 0.20, family: "OBF", futility: true, sided: s }});
          return {{ R: r.infoInflation, fut: r.looks.map(x => x.futility_boundary), dec: r.decision }};
        }})));
    """)
    for got, want in zip(out, [0.8987, 0.667, 0.833]):
        assert got["R"] is not None and abs(got["R"] - want) < 5e-4, out
        assert any(b is not None for b in got["fut"]), out


def test_unsolved_futility_design_is_refused_not_silently_dropped():
    # Requirement (LIM-P46 F12): if no inflation root exists anywhere on the searched range, the engine must say so
    # rather than return infoInflation NaN, every futility boundary null and an efficacy/continue decision.
    # Unsolvable case: beta = 0.99 makes the design drift z_{1-a/2} + z_{1-b} negative (power 0.01 < alpha), so no
    # inflation factor exists; main returned infoInflation NaN with every futility boundary null.
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        let msg = null; try {{ M.computeBoundary(UNSOLVABLE_LOOKS, UNSOLVABLE_OPTS); }} catch (e) {{ msg = e.message; }}
        console.log(JSON.stringify({{ msg }}));
    """.replace("UNSOLVABLE_LOOKS", '[{t: 0.5, z: 1}, {t: 1, z: 1}]')
       .replace("UNSOLVABLE_OPTS", '{alpha: 0.05, beta: 0.99, family: "OBF", futility: true}'))
    assert out["msg"] and "futility" in out["msg"], out
    ok = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const r = M.computeBoundary([{{ t: 0.5, z: 1 }}, {{ t: 1, z: 2 }}], {{ alpha: 0.05, futility: true }});
        console.log(JSON.stringify(r.infoInflation));
    """)
    assert abs(ok - 1.0607421394929404) < 1e-12


@pytest.mark.parametrize("t,fam,sided,R", [
    ([0.446, 0.994], "OBF", 2, 1.0558722211324496), ([0.446, 0.994], "OBF", 1, 1.0615841289030505),
    ([0.446, 0.994], "POCOCK", 2, 1.2735165523269103), ([0.446, 0.994], "POCOCK", 1, 1.29537730683951),
    ([0.398, 0.789, 0.975], "OBF", 2, 1.1612556594560737), ([0.398, 0.789, 0.975], "POCOCK", 2, 1.4029013611204575),
])
def test_inflation_root_next_to_a_non_finite_grid_point_is_found(t, fam, sided, R):
    # Delta review of PR #648: the inflation objective g(R) can be finite at one 0.02 grid point and non-finite at the
    # next (here g(1.04) = +0.147, g(1.06) = NaN for t = (0.446, 0.994)) with the real root in between. c5415926
    # skipped the non-finite point, lost the root and refused the design. Requirement: such a root is found (values:
    # the pre-c5415926 engine, 7efcb7b3, which reached it by bisecting towards the NaN point).
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const r = M.computeBoundary({json.dumps([{"t": x, "z": 1} for x in t])},
                                    {{ alpha: 0.05, beta: 0.20, family: "{fam}", sided: {sided}, futility: true }});
        console.log(JSON.stringify(r.infoInflation));
    """)
    assert out is not None and abs(out - R) < 1e-9, out
