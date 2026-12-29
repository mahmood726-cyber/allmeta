"""A required sample size must never be rounded DOWN (paper 46 validation, branch f1000/p46-tsa).

The normal formula needs 84.06 per arm: two whole arms of 85 give 170.
Inflating each control arm and maintaining equal allocation gives totals 214 (I2=.2) and 244 (D2=.3).
These allocation-preserving totals can exceed RTSA's ceiling of the aggregate requirement.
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
    assert totals == ["170", "214", "244"], totals
    assert all(int(row[2]) == 2 * int(row[1]) for row in rows)
    assert out["last"]["ris_total_n"] == 244
