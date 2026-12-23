"""B5 page-fault tests: registry-survival must say what the vendored engine does not do.

(1) A follow_up_max earlier than the last posted curve point makes the engine collapse the
    arm (tail censoring before later events): the page refuses that input.
(2) The quadratic-programming method ignores the number-at-risk table and caps events at the
    curve-implied ceiling: when the result came from QP the page warns, with the reconstructed
    vs posted event counts.
Both are logic in registry-survival/input-checks.js, wired in index.html.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")
HTML = (ROOT / "registry-survival" / "index.html").read_text(encoding="utf8")


def _node(body):
    pre = ("const RIPD=require('./shared/vendor/registry-ipd/engine.js');"
           "const RC=require('./registry-survival/input-checks.js');")
    r = subprocess.run([NODE, "-e", pre + body], capture_output=True, text=True, timeout=40, cwd=str(ROOT))
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


TRIAL = ("{nct_id:'A',time_unit:'months',arms:["
         "{arm_id:'e',label:'Drug',role:'experimental',N:200,total_events:131,follow_up_max:FU,"
         "km_points:[{t:0,S:1},{t:4,S:0.905},{t:8,S:0.81},{t:12,S:0.69},{t:16,S:0.59},{t:20,S:0.505}],"
         "number_at_risk:[{t:0,n:200},{t:8,n:150},{t:16,n:95}]},"
         "{arm_id:'c',label:'Placebo',role:'comparator',N:200,total_events:150,follow_up_max:FU,"
         "km_points:[{t:0,S:1},{t:4,S:0.86},{t:8,S:0.71},{t:12,S:0.55},{t:16,S:0.43},{t:20,S:0.33}],"
         "number_at_risk:[{t:0,n:200},{t:8,n:135},{t:16,n:78}]}]}")


def test_page_loads_and_uses_checks():
    assert 'src="input-checks.js"' in HTML
    assert "RegistryInputChecks" in HTML


def test_followup_before_last_point_is_refused():
    out = _node("const t=" + TRIAL.replace("FU", "10") + ";console.log(JSON.stringify(RC.refusals(t)))")
    assert len(out) == 2 and "follow_up_max" in out[0] and "20" in out[0]


def test_followup_after_last_point_not_refused():
    out = _node("const t=" + TRIAL.replace("FU", "24") + ";console.log(JSON.stringify(RC.refusals(t)))")
    assert out == []


def test_qp_result_warns_with_event_counts():
    body = ("const t=" + TRIAL.replace("FU", "24") + ";const r=RIPD.reconstruct(t,{bootstrap:0});"
            "console.log(JSON.stringify({m:r.method,w:RC.warnings(t,r)}))")
    out = _node(body)
    assert out["m"] == "qp"
    assert len(out["w"]) == 1
    w = out["w"][0]
    assert "number-at-risk" in w and "posted 131" in w and "99" in w


def test_non_qp_result_has_no_qp_warning():
    body = ("const t=" + TRIAL.replace("FU", "24") + ";const r=RIPD.reconstruct(t,{bootstrap:0,method:'guyot'});"
            "console.log(JSON.stringify(RC.warnings(t,r)))")
    assert _node(body) == []
