"""tsa: random-effects (DerSimonian-Laird) cumulative Z with the diversity-adjusted RIS (B7 review, 8 Dec 2026).

Before: the page computed only the fixed-effect inverse-variance cumulative Z. The TSA program and R (metafor
cumul(rma(yi, vi, method = "DL"))) also give the random-effects cumulative Z, with the required information size
adjusted for diversity: DARIS = RIS / (1 - D^2), D^2 = (V_DL - V_FE) / V_DL (Wetterslev 2009).
Requirement: a "Cumulative model" choice, fixed effect by default (results unchanged), random effects (DL) giving
metafor's cumulative estimate, SE, Z and tau^2 at every look, DARIS, t = cumulative information / DARIS, the exact
O'Brien-Fleming boundary at those t, and an R script that reproduces every displayed number in DL mode.
Oracle: tsa/tests/fixtures/tsa-re-oracle.R (magnesium trials, metafor::dat.egger2001[1:14, ]).
"""
from __future__ import annotations

import importlib.util as _ilu
import json
import re
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
O = json.loads((HERE / "fixtures" / "tsa-re-oracle.json").read_text(encoding="utf-8"))


def _load(name):
    spec = _ilu.spec_from_file_location("_tsa_re_" + name, HERE / (name + ".py"))
    mod = _ilu.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


ENG = _load("test_tsa_engine")
RC = _load("test_r_check")
HET = "A, -0.50, 0.25\nB, 0.10, 0.20\nC, -0.45, 0.18\nD, -0.05, 0.15\nE, -0.35, 0.12"
DATA = "\n".join("%s, %r, %r" % (s["label"], s["est"], s["se"]) for s in O["studies"])


def _compute(o):
    if ENG.NODE is None:
        pytest.skip("node not installed")
    r = subprocess.run([ENG.NODE, "-e", ENG.LOADER, str(HERE.parent / "index.html"), json.dumps(o)],
                       capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def _base(model=None):
    o = dict(alpha=O["alpha"], power=O["power"], delta=O["delta"], D=1,
             studies=[{"label": s["label"], "est": s["est"], "se": s["se"]} for s in O["studies"]], tGrid=O["t"])
    if model:
        o["model"] = model
    return o


def test_dl_cumulative_z_matches_metafor_cumul_at_every_look():
    r = _compute(_base("DL"))
    c = r["cumulative"]
    assert [x["cumMu"] for x in c] == pytest.approx(O["dl"]["estimate"], abs=1e-9)
    assert [x["cumSE"] for x in c] == pytest.approx(O["dl"]["se"], abs=1e-9)
    assert [x["z"] for x in c] == pytest.approx(O["dl"]["z"], abs=1e-9)
    assert [x["tau2"] for x in c] == pytest.approx(O["dl"]["tau2"], abs=1e-9)
    # the information axis stays the fixed-effect information (sum 1/SE^2), as in the TSA program
    assert [x["cumInfo"] for x in c] == pytest.approx(O["info"], rel=1e-12)


def test_dl_ris_is_diversity_adjusted_and_boundaries_match_r():
    r = _compute(_base("DL"))
    assert r["D2"] == pytest.approx(O["D2"], abs=1e-9)
    assert r["ris"] == pytest.approx(O["daris"], rel=1e-9)
    b = [x if x is not None else float("inf") for x in r["ob"]]
    want = [x if isinstance(x, (int, float)) else float("inf") for x in O["boundary"]]
    assert b[0] == want[0] == float("inf")              # first look: t = 0.0025, no alpha to spend in double precision
    # the boundary the page displays (last look, 3.703) to 1e-6
    assert b[-1] == pytest.approx(want[-1], abs=1e-6)
    # earlier looks are only plotted; their boundaries are 6.2 to 12.4 (tail probabilities < 1e-9) at closely spaced
    # looks, where the engine's default integration mesh (r = 64) is coarse in the far tail: |diff| up to 1.6e-4
    # (r = 256: < 1e-6). 1e-3 is far below the plot's resolution.
    assert b[1:-1] == pytest.approx(want[1:-1], abs=1e-3)


def test_fixed_effect_stays_the_default_and_unchanged():
    r = _compute(_base())
    assert [x["z"] for x in r["cumulative"]] == pytest.approx(O["fe"]["z"], abs=1e-9)
    assert r["ris"] == pytest.approx(O["ris"], rel=1e-12)


# ---- the page and its R script -------------------------------------------------------------------------------------

CASES = [
    dict(id="default", actions=[]),
    dict(id="dl", actions=[["fill", "#f-data", DATA], ["fill", "#f-delta", repr(O["delta"])], ["select", "#f-model", "DL"]]),
    dict(id="fe", actions=[["fill", "#f-data", DATA], ["fill", "#f-delta", repr(O["delta"])], ["select", "#f-model", "FE"]]),
    # the R user path in DL mode, on 5 heterogeneous trials. The magnesium design above has 14 looks with boundaries
    # up to 12.4 (tail probabilities near 1e-30); the script used to solve them with mvtnorm, which could not resolve them (uniroot
    # fails; in FE mode it runs for > 10 min) -- a limit of the existing R check, not of DL.
    dict(id="dl-pasted", actions=[["fill", "#f-data", HET], ["fill", "#f-delta", "0.25"], ["select", "#f-model", "DL"]]),
]


@pytest.fixture(scope="module")
def driven():
    if not (RC.NODE and RC.RSCRIPT and RC.PW and Path(RC.PW).is_dir()):
        pytest.skip("needs node, Rscript and ALM_PLAYWRIGHT_CORE=<dir of playwright-core>")
    r = subprocess.run([RC.NODE, "-e", RC.DRIVER, str(RC.ROOT), RC.APP, json.dumps(CASES)], capture_output=True,
                       text=True, timeout=300)
    assert r.returncode == 0, r.stderr
    return dict(zip([c["id"] for c in CASES], json.loads(r.stdout)))


def test_page_offers_dl_and_shows_metafor_dl_numbers_with_daris(driven):
    st = driven["dl"]["state"]
    assert st and st.get("model") == "DL", st
    p, K = st["page"], len(O["studies"])
    assert p["z"] == pytest.approx(O["dl"]["z"][-1], abs=1e-9)
    assert p["mu"] == pytest.approx(O["dl"]["estimate"][-1], abs=1e-9)
    assert p["lo"] == pytest.approx(O["dl"]["ci_lb"][-1], abs=1e-9) and p["hi"] == pytest.approx(O["dl"]["ci_ub"][-1], abs=1e-9)
    assert p["ris"] == pytest.approx(O["daris"], rel=1e-9) and p["pct"] == pytest.approx(O["now"]["pct"], rel=1e-9)
    assert p["bnd"] == pytest.approx(O["now"]["boundary"], abs=1e-6)
    assert p["tlo"] == pytest.approx(O["now"]["tsa_lo"], abs=1e-6) and p["thi"] == pytest.approx(O["now"]["tsa_hi"], abs=1e-6)
    stats = driven["dl"]["stats"]
    assert "%.2f" % O["dl"]["z"][-1] in stats and "%.1f" % O["daris"] in stats and "63.2%" in stats, stats
    assert p["k"] == K


def test_fixed_effect_is_the_default_model(driven):
    assert driven["default"]["state"].get("model", "FE") == "FE"
    fe = driven["fe"]["state"]["page"]
    assert fe["z"] == pytest.approx(O["fe"]["z"][-1], abs=1e-9) and fe["ris"] == pytest.approx(O["ris"], rel=1e-12)


def test_r_script_reproduces_the_dl_analysis(driven, tmp_path):
    st = driven["dl-pasted"]["state"]
    assert st["model"] == "DL" and st["page"]["D2"] > 0, st     # tau^2 > 0 here: a real diversity adjustment
    script = driven["dl-pasted"]["script"]
    assert re.search(r'^model <- "DL"', script, re.M) and "method = model" in script
    lines = RC.run_r(tmp_path, "dl", script)
    m = re.match(r"^MATCH (\d+)/(\d+)$", lines[-1])
    assert m and m.group(1) == m.group(2) and int(m.group(1)) == 14, "\n".join(lines[-20:])
