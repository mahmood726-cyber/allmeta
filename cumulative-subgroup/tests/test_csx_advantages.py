"""Extended-analysis panel: input checks R lacks (brief section 7B). R evidence, metafor 5.2-1 / meta 8.5-0 on the
same rows (lane p14parapp1 adv/adv.R, adv.out):
  cumul(rma(yi, vi), order = year) with one year NA drops that study without a message (k 1, 2 instead of 3 rows);
  metagen(TE = 0, pval = .2) replaces the SE by NA ("Zero values in seTE replaced by NAs") and pools without the row;
  metagen(TE = .9, lower = .1, upper = .7) accepts an estimate outside its own limits silently;
  rma(yi, vi) with vi = 0 fits with warnings only.
The panel refuses each, naming the row. CSX_HTML may point at another copy of the page (used to show the test fails
when these checks are removed)."""
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
HTML = os.environ.get("CSX_HTML") or str(REPO / "cumulative-subgroup" / "index.html")
JS = r"""
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const context = vm.createContext({window: {}});
vm.runInContext(fs.readFileSync(path.join(input.root, 'shared', 'ma-core.js'), 'utf8'), context);
const m = fs.readFileSync(input.html, 'utf8').match(/<script id="csx-engine">([\s\S]*?)<\/script>/);
vm.runInContext(m[1], context);
const out = input.cases.map(c => { try { context.window.AlmCsx.analyze(c.csv, c.s); return null; } catch (e) { return String(e.message); } });
process.stdout.write(JSON.stringify(out));
"""
BASE = dict(format="se", level_ci=0.95, view="cumulative", order="row", desc=False, collapse=False, method="DL", tau2="")
CASES = [
    ("missing year under year order (R cumul drops the study)", "label,est,vi,year\na,.1,.04,2001\nb,.3,.01,\nc,.2,.01,2003",
     dict(BASE, format="vi", order="year"), "row 2"),
    ("estimate 0 with a p-value (R sets SE to NA and pools without it)", "label,est,pval\na,0,.2\nb,.3,.2",
     dict(BASE, format="p"), "row 1"),
    ("estimate outside its limits (R accepts)", "label,est,lower,upper\na,.9,.1,.7\nb,.3,.1,.5",
     dict(BASE, format="ci"), "row 1"),
    ("zero sampling variance (R fits with warnings)", "label,est,vi\na,.1,0\nb,.3,.01", dict(BASE, format="vi"), "row 1"),
]


@pytest.fixture(scope="module")
def refusals():
    p = subprocess.run([shutil.which("node"), "-e", JS], input=json.dumps(
        {"root": str(REPO), "html": HTML, "cases": [{"csv": c, "s": s} for _, c, s, _ in CASES]}),
        capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout)


@pytest.mark.parametrize("i", range(len(CASES)), ids=[c[0] for c in CASES])
def test_panel_refuses_input_that_r_accepts_silently(refusals, i):
    msg = refusals[i]
    assert msg is not None, CASES[i][0] + ": analysis ran"
    assert CASES[i][3] in msg.lower(), msg
