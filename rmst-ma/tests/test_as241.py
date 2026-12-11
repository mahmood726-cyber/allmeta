"""rmst-ma pooled CI uses R's normal quantile (P37; page-local AS 241, decision of 30 Nov 2026).

Requirement: the displayed pooled 95% CI equals R's mu +/- qnorm(0.975) * se. shared/ma-core.js uses Acklam's
approximation (qnorm(0.975) is 1.58e-9 high; an RMST CI in days moved by ~4e-8), and it may not be changed (it is a
dependency of emailed papers), so rmst-ma recomputes its pooled Wald limits with rmst-ma/qnorm-as241.js.
R reference values: R 4.6.0, qnorm(p), printed with sprintf("%.17g").
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[1]
ROOT = APP.parent
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")

R_QNORM = {0.975: 1.9599639845400536, 0.995: 2.5758293035488999, 0.9: 1.2815515655446008, 0.5: 0.0,
           0.025: -1.9599639845400538, 1e-10: -6.3613409024040557, 1 - 1e-12: 7.0344869100478356,
           0.6: 0.25334710313579978, 1e-300: -37.047096299361201}


def _node(script: str):
    res = subprocess.run([NODE, "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=60,
                         check=False, cwd=str(ROOT))
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout.strip().splitlines()[-1])


def test_page_local_qnorm_equals_R_exactly():
    got = _node("const Q=require('./rmst-ma/qnorm-as241.js');console.log(JSON.stringify("
                + json.dumps(list(R_QNORM)) + ".map(p=>Q.qnorm(p))))")
    for (p, r), g in zip(R_QNORM.items(), got):
        assert g == r, (p, g, r)


def test_page_loads_the_module_before_its_script():
    html = (APP / "index.html").read_text(encoding="utf-8")
    srcs = re.findall(r'<script\b[^>]*\bsrc="([^"]+)"', html)
    assert "qnorm-as241.js" in srcs
    assert srcs.index("qnorm-as241.js") > srcs.index("../shared/ma-core.js")


def test_displayed_pooled_limits_are_R_limits():
    # The page's pooledLimits() (taken verbatim from index.html) applied to ma-core's pool on a days-scale example.
    html = (APP / "index.html").read_text(encoding="utf-8")
    m = re.search(r"\n(\s*)function pooledLimits\(r\) \{.*?\n\1\}\n", html, re.S)
    assert m, "pooledLimits() not found in rmst-ma/index.html"
    script = ("global.window=global;const M=require('./shared/ma-core.js');require('./rmst-ma/qnorm-as241.js');"
              + m.group(0)
              + "const r=M.pool([180,95,240,130],[900,1600,2500,1225],{method:'REML',pi:true});const acklamLo=r.ciLo;"
              "pooledLimits(r);console.log(JSON.stringify({mu:r.mu,se:r.se,lo:r.ciLo,hi:r.ciHi,acklamLo}))")
    out = _node(script)
    z = R_QNORM[0.975]
    assert out["lo"] == out["mu"] - z * out["se"]
    assert out["hi"] == out["mu"] + z * out["se"]
    assert abs(out["acklamLo"] - out["lo"]) > 1e-8  # the shared quantile is measurably off on this scale
