"""A required sample size must never be rounded DOWN (paper 46 validation, branch f1000/p46-tsa).

Reference: RTSA 0.2.2 ris(outcome = "MD", mc = 0.5, sd_mc = 1, alpha = 0.05, beta = 0.1, side = 2): NF = 169;
with D2 = 0.3, NR_D2 = ceiling(169 / (1 - 0.3)) = 242; with I2 = 0.2, NR_I2 = ceiling(169 / 0.8) = 212.
The page previously printed toFixed(0) of 241.43 (= 241) for the D2-adjusted RIS.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")

RUN = r"""
const fs = require('fs'), vm = require('vm');
const html = fs.readFileSync(process.argv[1], 'utf8'), vals = JSON.parse(process.argv[2]);
const els = {}, L = {};
const el = (id) => els[id] || (els[id] = { id, value: vals[id] === undefined ? '' : String(vals[id]), innerHTML: '', style: {},
  addEventListener(t, f) { L[id + t] = f; }, insertAdjacentHTML() {} });
const ctx = { document: { getElementById: el, querySelector: () => null, readyState: 'complete', addEventListener() {} },
  console, Math, JSON, Number, setTimeout() {} };
ctx.window = ctx; vm.createContext(ctx);
for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) if (m[1].includes('__almPowerMA')) vm.runInContext(m[1], ctx);
console.log(JSON.stringify({ body: els['tbl-body'].innerHTML, last: ctx.__almLastPowerMA() }));
"""


def test_adjusted_sizes_are_rounded_up():
    vals = {"outcome": "continuous", "alpha": 0.05, "power": 0.9, "ratio": 1, "i2": 20, "d2": 30, "md": 0.5, "sd-c": 1,
            "p0": 0.15, "rrr": 0.2}
    r = subprocess.run([NODE, "-e", RUN, str(APP / "index.html"), json.dumps(vals)], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout.strip().splitlines()[-1])
    rows = [re.findall(r"<td>(.*?)</td>", tr) for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", out["body"])]
    totals = [row[2] for row in rows]
    assert totals == ["169", "212", "242"], totals
    assert out["last"]["ris_total_n"] == 242


def test_continuous_unequal_allocation_uses_the_two_sample_variance():
    """Var(mean_T - mean_C) = SD^2 (1/n_T + 1/n_C); with ratio = n_T/n_C this is SD^2 (1 + 1/ratio) / n_C, so
    n_control = (z_{1-a/2} + z_power)^2 (1 + 1/ratio) / (MD/SD)^2 and total = n_control (1 + ratio).
    The page used the equal-allocation factor 2 for every ratio, so a 2:1 design was oversized (85 control, 253 total
    instead of 64 and 190). Equal allocation (ratio 1) is unchanged."""
    from statistics import NormalDist
    z = NormalDist().inv_cdf
    vals = {"outcome": "continuous", "alpha": 0.05, "power": 0.9, "ratio": 2, "i2": 0, "d2": 0, "md": 0.5, "sd-c": 1,
            "p0": 0.15, "rrr": 0.2}
    r = subprocess.run([NODE, "-e", RUN, str(APP / "index.html"), json.dumps(vals)], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout.strip().splitlines()[-1])
    n_c = (z(0.975) + z(0.9)) ** 2 * (1 + 1 / 2) / 0.5 ** 2
    import math
    assert out["last"]["single_study_n_per_arm"] == math.ceil(n_c) == 64
    assert out["last"]["single_study_total_n"] == math.ceil(n_c * 3) == 190


RUN2 = RUN.replace("console.log(JSON.stringify({ body: els['tbl-body'].innerHTML, last: ctx.__almLastPowerMA() }));", r"""
const first = { body: els['tbl-body'].innerHTML, last: ctx.__almLastPowerMA() };
for (const [k, v] of Object.entries(JSON.parse(process.argv[3]))) el(k).value = String(v);
L['btn-runclick']();
console.log(JSON.stringify({ first, body: els['tbl-body'].innerHTML, plot: els['plot'].innerHTML, last: ctx.__almLastPowerMA() }));
""")


@pytest.mark.parametrize("bad", [{"sd-c": -1}, {"sd-c": 0}, {"ratio": 0}, {"ratio": -2}, {"alpha": 1.5}, {"alpha": 0},
                                 {"power": 1}, {"power": 0.3}, {"i2": -10}, {"d2": 100}, {"md": "x"}])
def test_inputs_outside_their_domain_are_refused_and_clear_the_previous_result(bad):
    """LIM-P46 F10 + F11: a negative/zero SD, a non-positive allocation ratio, alpha or power outside (0, 1) (power
    below 0.5 makes z_power negative), negative or >= 100% heterogeneity, or a non-numeric effect is not a design. The
    page computed sizes from several of these (SD -1 gives the size of SD 1; I2 -10% deflates the size) and, where it
    refused, left the previous table and export on screen. Requirement: no table, no plot, no exported result."""
    vals = {"outcome": "continuous", "alpha": 0.05, "power": 0.9, "ratio": 1, "i2": 20, "d2": 30, "md": 0.5, "sd-c": 1,
            "p0": 0.15, "rrr": 0.2}
    r = subprocess.run([NODE, "-e", RUN2, str(APP / "index.html"), json.dumps(vals), json.dumps(bad)],
                       capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout.strip().splitlines()[-1])
    assert out["first"]["last"]["single_study_total_n"] == 169      # the valid design was shown first
    assert out["body"] == "" and out["last"] is None, (bad, out["body"])
    assert "<path" not in out["plot"] and "<polyline" not in out["plot"], bad
