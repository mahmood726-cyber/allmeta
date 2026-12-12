"""Extended-analysis panel (#csx-panel), batch 1: engine contract against fixed R values.

R values below were produced by metafor 5.2-1 / meta 8.5-0 on R 4.6.0 (--vanilla) on toy rows
(lane p14parapp1, prereg af2ecd8 probe1.R/probe1.out). The browser comparison over the full
pre-registered corpus is separate; this file pins the engine's definitions."""
import json
import math
import re
import shutil
import subprocess
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[1]
REPO = APP.parent
HTML = (APP / "index.html").read_text(encoding="utf-8")

ENGINE = r"""
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const context = vm.createContext({window: {}});
vm.runInContext(fs.readFileSync(path.join(input.root, 'shared', 'ma-core.js'), 'utf8'), context);
const html = fs.readFileSync(path.join(input.root, 'cumulative-subgroup/index.html'), 'utf8');
const match = html.match(/<script id="csx-engine">([\s\S]*?)<\/script>/);
if (!match) throw Error('csx engine script missing');
vm.runInContext(match[1], context);
const api = context.window.AlmCsx;
const run = (csv, s) => { try { return api.analyze(csv, s); } catch (e) { return {refused: String(e.message)}; } };
process.stdout.write(JSON.stringify(input.cases.map(c => run(c.csv, c.settings))));
"""


def engine(cases):
    exe = shutil.which("node")
    assert exe, "Node is required; this test must not silently skip."
    proc = subprocess.run([exe, "-e", ENGINE], input=json.dumps({"root": str(REPO), "cases": cases}),
                          text=True, encoding="utf-8", capture_output=True, timeout=120)
    assert proc.returncode == 0, proc.stdout + "\n" + proc.stderr
    return json.loads(proc.stdout)


TOY = "label,est,vi,year\na,.1,.04,2001\nb,.3,.02,2000\nc,-.2,.09,2001\nd,.5,.05,2000\ne,.25,.03,2002"
BASE = dict(format="vi", level_ci=0.95, view="cumulative", order="row", desc=False, collapse=False,
            method="DL", tau2="")
# metafor rma(yi, vi, method=M) on all five TOY rows: tau2, estimate (17 significant digits)
R_FULL = {
    "FE": (0.0, 0.24103585657370508), "DL": (0.0016740226986128673, 0.23967057378076545),
    "HE": (0.022000000000000006, 0.22835610268728418), "HS": (0.0, 0.24103585657370508),
    "HSk": (0.0015803320582213024, 0.23974419539241132), "SJ": (0.030215202116420193, 0.22529992575624919),
    "PM": (0.0025723613510779783, 0.23898012813607913), "EB": (0.0025723613512447893, 0.23898012813595354),
}


def close(a, b, tol):
    return a is not None and math.isfinite(a) and abs(a - b) <= tol * max(1.0, abs(b))


def test_panel_is_outside_main_and_mounted_from_a_template():
    main_end = HTML.index("</main>")
    assert HTML.index('<details id="csx-panel"') > main_end
    assert HTML.index('<details id="csx-panel"') > HTML.index('<details id="p14-panel"')
    assert '<template id="csx-controls">' in HTML
    assert re.search(r'<details id="csx-panel"[^>]*role="region"[^>]*aria-label="Extended analysis"', HTML)


def test_every_estimator_matches_metafor_on_the_toy_rows():
    cases = [dict(csv=TOY, settings=dict(BASE, method=m)) for m in R_FULL]
    for (m, (t2, mu)), res in zip(R_FULL.items(), engine(cases)):
        last = res["steps"][-1]
        assert last["k"] == 5
        tol = 1e-6 if m in ("PM", "EB") else 1e-9
        assert close(last["tau2"], t2, tol), (m, last["tau2"], t2)
        assert close(last["est"], mu, 1e-9 if m not in ("PM", "EB") else 1e-6), (m, last["est"], mu)
        assert last["ci_rule"] == "z" and last["dist"] == "normal"
        assert close(last["ci_hi"] - last["est"], 1.959963984540054 * last["se"], 1e-12)


def test_cumulative_order_ties_descending_and_collapse_follow_metafor_cumul():
    s = dict(BASE, order="year")
    up, col, down = engine([dict(csv=TOY, settings=s), dict(csv=TOY, settings=dict(s, collapse=True)),
                            dict(csv=TOY, settings=dict(s, desc=True))])
    # metafor cumul(rma(yi,vi,method="DL"), order=year [, collapse=TRUE]) and order=-year
    want_up = [0.3, 0.3571429, 0.2894737, 0.2249058, 0.2396706]
    assert [round(x["est"], 7) for x in up["steps"]] == want_up
    assert [x["members"] for x in up["steps"]][:2] == [[1], [1, 3]]
    assert [round(x["est"], 7) for x in col["steps"]] == [0.3571429, 0.2249058, 0.2396706]
    assert [x["k"] for x in col["steps"]] == [2, 4, 5]
    assert [round(x["est"], 7) for x in down["steps"]] == [0.25, 0.1857143, 0.124, 0.1976744, 0.2396706]
    assert [x["members"][-1] for x in down["steps"]] == [4, 0, 2, 1, 3]


def test_k1_step_fixed_tau2_and_inverse_variance_q():
    one = "label,est,vi\na,.3,.04\nb,.1,.02"
    fixed, = engine([dict(csv=one, settings=dict(BASE, method="FIXED", tau2="0.2"))])
    s1 = fixed["steps"][0]
    assert s1["k"] == 1 and s1["tau2"] == 0.2 and close(s1["se"], math.sqrt(0.24), 1e-12)
    assert s1["ci_rule"] == "z_k1" and s1["Q"] == 0 and s1["Q_df"] == 0 and s1["Q_p"] is None
    full, = engine([dict(csv=TOY, settings=dict(BASE, method="PM"))])
    w = [1 / v for v in (.04, .02, .09, .05, .03)]
    y = [.1, .3, -.2, .5, .25]
    mu = sum(a * b for a, b in zip(w, y)) / sum(w)
    q = sum(a * (b - mu) ** 2 for a, b in zip(w, y))
    assert close(full["steps"][-1]["Q"], q, 1e-12) and full["steps"][-1]["Q_df"] == 4


def test_input_formats_reproduce_meta_metagen_standard_errors():
    # meta::metagen seTE (probe1.out): pval -> 0.09738289, 0.2340912; pval+df -> 0.08477038, 0.203268;
    # CI level .9 -> 0.1519892, 0.2127849; CI with df -> 0.0900432, 0.1547196; no TE -> midpoints .25, .45
    cases = [
        dict(csv="label,est,pval\na,.2,.04\nb,-.3,.2", settings=dict(BASE, format="p")),
        dict(csv="label,est,pval,df\na,.2,.04,10\nb,-.3,.2,5", settings=dict(BASE, format="p")),
        dict(csv="label,est,lower,upper\na,.2,0,.5\nb,.5,.1,.8", settings=dict(BASE, format="ci", level_ci=0.9)),
        dict(csv="label,est,lower,upper,df\na,.2,0,.5,4\nb,.5,.1,.8,9", settings=dict(BASE, format="ci")),
        dict(csv="label,est,lower,upper\na,,0,.5\nb,,.1,.8", settings=dict(BASE, format="ci")),
    ]
    want = [(0.09738289, 0.2340912), (0.08477038, 0.203268), (0.1519892, 0.2127849), (0.0900432, 0.1547196)]
    out = engine(cases)
    for res, (a, b) in zip(out, want):
        se = [math.sqrt(r["vi"]) for r in res["rows"]]
        assert abs(se[0] - a) < 5e-7 and abs(se[1] - b) < 5e-7, (se, a, b)
    assert [r["yi"] for r in out[4]["rows"]] == [0.25, 0.45]


def test_exclusion_and_subgroup_fits():
    csv = "label,est,vi,group,exclude\na,.1,.04,B,0\nb,.3,.02,A,0\nc,-.2,.09,A,1\nd,.5,.05,B,0\ne,.25,.03,A,0"
    res, = engine([dict(csv=csv, settings=dict(BASE, view="subgroup", method="FE"))])
    assert [g["id"] for g in res["groups"]] == ["A", "B"]
    assert [g["members"] for g in res["groups"]] == [[1, 4], [0, 3]]
    assert res["overall"]["k"] == 4 and [r["excluded"] for r in res["rows"]] == [False, False, True, False, False]
    assert res["schema"] == "cumsub-ext-v1" and "pi_lo" in res["not_in_this_batch"]


@pytest.mark.parametrize("csv,settings,fragment", [
    ("label,est,se,foo\na,.1,.2,1\nb,.3,.1,2", {}, "unknown column"),
    ("label,est,se,se\na,.1,.2,.2\nb,.3,.1,.1", {}, "duplicate column"),
    ("label,est,se\na,.1,.2\nb,1e,.1", {}, "row 2"),
    ("label,est,se\na,.1,0\nb,.3,.1", {}, "row 1"),
    ("label,est,lower,upper\na,.1,.5,-.3\nb,.3,.1,.7", {"format": "ci"}, "row 1"),
    ("label,est,pval\na,0,.2\nb,.3,.2", {"format": "p"}, "row 1"),
    ("label,est,se,exclude\na,.1,.2,0\nb,.3,.1,1\nc,.2,.1,1", {}, "fewer than 2"),
    ("label,est,se\na,.1,.2\nb,.3,.1", {"collapse": True}, "collapse"),
    ("label,est,se\na,.1,.2\nb,.3,.1", {"method": "FIXED", "tau2": "-0.1"}, "tau2"),
    ("label,est,se,group\na,.1,.2,A\nb,.3,.1,A", {"view": "subgroup"}, "two groups"),
    ("label,est,se,weight\na,.1,.2,1\nb,.3,.1,2", {}, "not in this batch"),
    ("", {}, "no data"),
])
def test_refusals_name_the_reason(csv, settings, fragment):
    res, = engine([dict(csv=csv, settings=dict(BASE, **{"format": "se", **settings}))])
    assert "refused" in res and fragment in res["refused"].lower(), res


def test_review_fixes_ci_without_est_column_tails_and_group_collision():
    # Codex review (lane p14parapp1): an est column is optional for CI input; extreme t tails must not overflow;
    # a literal "(ungrouped)" group may not silently merge with empty groups; df above 1e6 is refused.
    out = engine([
        dict(csv="label,lower,upper\na,0,.5\nb,.1,.8", settings=dict(BASE, format="ci")),
        dict(csv="label,est,pval,df\na,1e150,1e-160,1\nb,.2,.3,", settings=dict(BASE, format="p")),
        dict(csv="label,est,se,group\na,0,1,\nb,10,1,(ungrouped)\nc,1,1,A", settings=dict(BASE, format="se", view="subgroup")),
        dict(csv="label,est,lower,upper,df\na,.1,0,.5,2e6\nb,.3,.1,.7,4", settings=dict(BASE, format="ci")),
    ])
    assert [r["yi"] for r in out[0]["rows"]] == [0.25, 0.45]
    se = math.sqrt(out[1]["rows"][0]["vi"])          # Cauchy: q = tan(pi/2 - pi*5e-161)
    assert close(se, 1e150 / (1 / math.tan(math.pi * 5e-161)), 1e-12), se
    assert "refused" in out[2] and "(ungrouped)" in out[2]["refused"]
    assert "refused" in out[3] and "df" in out[3]["refused"]
