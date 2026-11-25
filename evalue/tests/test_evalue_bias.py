"""evalue/evalue-bias.js against formulas of the frozen P22 parity addendum (sections 4.1 and 5),
evaluated independently in 60-digit decimal arithmetic, and the paper anchors. No R is run here:
this is not the pre-registered comparison and uses other seeds."""
import json
import math
import random
import shutil
import subprocess
from decimal import Decimal as D, getcontext
from pathlib import Path
from statistics import NormalDist

import pytest

getcontext().prec = 60
APP = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")
RUN = r"""
const B=require(process.argv[1]);const cs=JSON.parse(require('fs').readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(cs.map(([p,i])=>{try{const o=B.compute(p,i);
 for(const v of Object.values(o.results).flat())if(typeof v==='number'&&!Number.isFinite(v))throw Error('non-finite escaped');
 return o;}catch(e){if(!(e instanceof RangeError))throw e;return {refused:e.message};}})));
"""


def run(cases):
    r = subprocess.run([NODE, "-e", RUN, str(APP / "evalue-bias.js")], input=json.dumps(cases),
                       capture_output=True, text=True, encoding="utf-8", timeout=600)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout)
    assert len(out) == len(cases)
    return out


def one(panel, **inputs):
    return run([[panel, inputs]])[0]


def close(a, ref, what=""):
    ref = float(ref)
    assert isinstance(a, (int, float)) and abs(a - ref) <= min(5e-5, 1e-9 * max(1, abs(ref))), (what, a, ref)


def g(w):
    return w + (w * (w - 1)).sqrt()


def z_of(alpha):
    return D(NormalDist().inv_cdf(1 - alpha / 2))


# ---------------------------------------------------------------- selection-bias E-values
P = {"sp": {"RR_AU|S=1", "RR_UY|S=1"},
     "": {"RR_UY|A=1", "RR_SU|A=1", "RR_UY|A=0", "RR_SU|A=0"},
     "u": {"RR_UY|A=1", "RR_UY|A=0"}, "i": {"RR_UY|A=1", "RR_SU|A=1"}, "d": {"RR_UY|A=0", "RR_SU|A=0"},
     "ui": {"RR_UY|A=1"}, "ud": {"RR_UY|A=0"}}
SETS = list(P)


def flags(s):
    return {"sel_pop": s == "sp", "s_eq_u": s.startswith("u"), "risk_inc": s.endswith("i"), "risk_dec": s.endswith("d")}


def mapped(m, x, rare):
    x = D(x)
    if m == "RR" or rare:
        return x
    if m == "OR":
        return x.sqrt()
    h = D("0.5")
    return (1 - h ** x.sqrt()) / (1 - h ** (1 / x).sqrt())


def summary(s, w):
    return g(w) if s in ("sp", "i", "d") else w if s in ("ui", "ud") else w.sqrt() if s == "u" else g(w.sqrt())


def test_sel_random_against_decimal():
    rng = random.Random(90101)
    cases, refs = [], []
    for k in range(420):
        m, rare, s = rng.choice(["RR", "OR", "HR"]), rng.random() < 0.3, SETS[k % 7]
        est = math.exp(rng.gauss(0, 0.8))
        lo, hi = est * math.exp(-rng.expovariate(2) - 0.01), est * math.exp(rng.expovariate(2) + 0.01)
        tv = math.exp(rng.gauss(0, 0.4)) if rng.random() < 0.5 else None
        ci = rng.random() < 0.8
        i = {"measure": m, "est": repr(est), "lo": repr(lo) if ci else "", "hi": repr(hi) if ci else "", "rare": rare,
             "true": "" if tv is None else repr(tv), **flags(s)}
        e, t = mapped(m, repr(est), rare), mapped(m, repr(tv) if tv else "1", rare)
        L, U = (mapped(m, repr(lo), rare), mapped(m, repr(hi), rare)) if ci else (None, None)

        def ev(x):
            return summary(s, max(x / t, t / x))
        sci = None
        if ci:
            sci = (1 if L < t else ev(L)) if e > t else (1 if U > t else ev(U))
        cases.append(["sel", i])
        refs.append((s, {"rr": e, "rr_lo": L, "rr_hi": U, "s_point": ev(e), "s_ci": sci}))
    for (c, out), (s, ref) in zip(zip(cases, run(cases)), refs):
        assert "refused" not in out, (c, out)
        assert set(out["results"]) == set(ref) | {"params"}
        for k, v in ref.items():
            if v is None:
                assert out["results"][k] is None
            else:
                close(out["results"][k], v, (c, k))
        assert len(out["results"]["params"]) == len(P[s]) and set(out["results"]["params"]) == P[s]


def test_sel_paper_anchors():
    def s(x, name):
        return one("sel", measure="RR", est=str(x), **flags(name))["results"]["s_point"]
    assert round(s(73.1, ""), 1) == 16.6 and round(s(13.0, ""), 1) == 6.7
    assert round(s(1.5, "sp"), 2) == 2.37 and round(s(1.22, "sp"), 2) == 1.74
    assert s(5.2, "ui") == 5.2


def test_sel_ci_rule_boundaries():
    def ci(**k):
        return one("sel", measure="RR", **k)["results"]
    assert ci(est="2", lo="1", hi="3")["s_ci"] == 1
    assert ci(est="2", lo="0.9", hi="3")["s_ci"] == 1
    assert ci(est="0.5", lo="0.3", hi="1")["s_ci"] == 1
    assert ci(est="0.5", lo="0.3", hi="1.2")["s_ci"] == 1
    close(ci(est="0.5", lo="0.3", hi="0.8")["s_ci"], g((1 / D("0.8")).sqrt()))
    r = ci(est="1.3", lo="1.1", hi="1.5", true="1.3", s_eq_u=True)
    assert r["s_point"] == 1 and r["s_ci"] == 1
    r = ci(est="2", lo="1.5", hi="3", true="2.5")      # upper limit is the relevant one and passes the true value
    assert r["s_ci"] == 1
    close(ci(est="2", lo="1.5", hi="2.4", true="3")["s_ci"], g((D(3) / D("2.4")).sqrt()))


def test_sel_pop_with_another_assumption_is_refused():      # coordinator ruling R1
    for extra in ({"s_eq_u": True}, {"risk_inc": True}, {"risk_dec": True}, {"risk_dec": True, "s_eq_u": True}):
        assert one("sel", measure="RR", est="2", sel_pop=True, **extra).get("refused"), extra
    assert "refused" not in one("sel", measure="OR", est="2", sel_pop=True, rare=True)


# ---------------------------------------------------------------- risk difference with alpha and grid
def rd_reference(n11, n10, n01, n00, tv, alpha, grid):
    N1, N0 = D(n11 + n10), D(n01 + n00)
    n, p1, p0 = N1 + N0, D(n11) / N1, D(n01) / N0
    f, rd, z, t = N1 / n, p1 - p0, z_of(alpha), D(tv)
    v1, v0 = p1 * (1 - p1) / N1, p0 * (1 - p0) / N0
    half = z * (v1 + v0).sqrt()
    b = t + p0 * (1 - f) - p1 * f
    bf = (-b + (b * b + 4 * p0 * f * p1 * (1 - f)).sqrt()) / (2 * p0 * f)
    assert abs((p1 - p0 * bf) * (f + (1 - f) / bf) - t) < D("1e-40")
    out = {"e_point": g(bf), "rd": rd, "rd_lo": rd - half, "rd_hi": rd + half, "bf": bf, "alpha": alpha, "grid": grid, "e_lower": D(1)}
    if rd - half > t:
        def low(B):
            V = (v1 + B * B * v0) * (f + (1 - f) / B) ** 2 + (p1 - p0 * B) ** 2 * (1 - 1 / B) ** 2 * f * (1 - f) / n
            return (p1 - p0 * B) * (f + (1 - f) / B) - z * V.sqrt()
        out["e_lower"], gd = None, D(repr(grid))
        for i in range(int(math.floor(float((bf - 1) / gd) + 1e-10)) + 1):
            B = min(1 + i * gd, bf)
            if low(B) <= t:
                out["e_lower"] = g(B)
                break
    return out


def test_rdopt_random_against_decimal():
    rng = random.Random(90102)
    cases, refs = [], []
    while len(cases) < 160:
        N1, N0 = rng.randint(20, 400), rng.randint(20, 400)
        n11, n01 = rng.randint(1, N1 - 1), rng.randint(1, N0 - 1)
        tv = rng.choice([0, 0, 0.05, -0.1])
        if not 0 <= n11 / N1 - n01 / N0 or n11 / N1 - n01 / N0 - tv < 1e-6:
            continue
        alpha, grid = rng.choice([0.01, 0.05, 0.1, 0.5]), rng.choice([0.01, 0.02, 0.05])
        cells = {"n11": n11, "n10": N1 - n11, "n01": n01, "n00": N0 - n01}
        cases.append(["rdopt", {**{k: str(v) for k, v in cells.items()}, "true": str(tv), "alpha": str(alpha), "grid": str(grid)}])
        refs.append(rd_reference(*cells.values(), tv, alpha, grid))
    searched = 0
    for c, out, ref in zip(cases, run(cases), refs):
        assert "refused" not in out, (c, out)
        assert set(out["results"]) == set(ref)
        for k, v in ref.items():
            if v is None:
                assert out["results"][k] is None
            else:
                close(out["results"][k], v, (c, k))
        searched += ref["e_lower"] is not None and ref["e_lower"] > 1
    assert searched > 40


def test_rdopt_defaults_and_fine_grid():
    cells = {"n11": "30", "n10": "70", "n01": "10", "n00": "90"}
    ref = rd_reference(30, 70, 10, 90, 0, 0.05, 1e-4)
    for extra in ({}, {"true": "", "alpha": " ", "grid": ""}, {"true": "0", "alpha": "5e-2", "grid": ".0001"}):
        r = one("rdopt", **cells, **extra)["results"]
        for k, v in ref.items():
            close(r[k], v, k)


def test_rdopt_no_crossing_is_a_dash_with_note():
    out = one("rdopt", n11="300", n10="700", n01="100", n00="900", grid="5")
    assert out["results"]["e_lower"] is None
    assert out["notes"] == ["grid step too coarse: no grid point reaches the true value"]
    out = one("rdopt", n11="12", n10="88", n01="10", n00="90", grid="5")   # interval includes 0: no search
    assert out["results"]["e_lower"] == 1 and out["notes"] == []


# ---------------------------------------------------------------- risk ratio from counts
def test_rr22_random_against_decimal():
    rng = random.Random(90103)
    cases, refs = [], []
    for _ in range(200):
        a, b, c, d = rng.randint(1, 500), rng.randint(0, 500), rng.randint(1, 500), rng.randint(0, 500)
        alpha = rng.choice([0.01, 0.05, 0.1, 0.5])
        rr = D(a) / D(a + b) / (D(c) / D(c + d))
        half = z_of(alpha) * (1 / D(a) - 1 / D(a + b) + 1 / D(c) - 1 / D(c + d)).sqrt()
        cases.append(["rr22", {"n11": str(a), "n10": str(b), "n01": str(c), "n00": str(d), "alpha": str(alpha)}])
        refs.append({"rr": rr, "lo": (rr.ln() - half).exp(), "hi": (rr.ln() + half).exp()})
    for c, out, ref in zip(cases, run(cases), refs):
        assert set(out["results"]) == set(ref), (c, out)
        for k, v in ref.items():
            close(out["results"][k], v, (c, k))
    r = one("rr22", n11="5", n10="0", n01="7", n00="0")["results"]
    assert r == {"rr": 1, "lo": 1, "hi": 1}


# ---------------------------------------------------------------- bias-factor curve
def test_biasplot_curve():
    for rr, xmax in (("2", "20"), ("0.5", "20"), ("1.01", "3"), ("5", "5.5"), ("0.1", "1e3")):
        r = one("biasplot", rr=rr, xmax=xmax)["results"]
        w = max(D(rr), 1 / D(rr))
        close(r["rr_used"], w)
        close(r["e"], g(w))
        assert len(r["x"]) == len(r["y"]) == 200
        for i in range(200):
            x = w + (D(xmax) - w) * (i + 1) / 200
            close(r["x"][i], x)
            close(r["y"][i], w + w * (w - 1) / (x - w))
        assert r["x"][-1] == float(xmax)


# ---------------------------------------------------------------- refusals (section 5) and number grammar
OKS = {"sel": {"measure": "RR", "est": "2", "lo": "1.5", "hi": "2.7"},
       "rdopt": {"n11": "30", "n10": "70", "n01": "10", "n00": "90"},
       "rr22": {"n11": "30", "n10": "70", "n01": "10", "n00": "90"},
       "biasplot": {"rr": "2", "xmax": "20"}}
SEL = [{"measure": "SMD"}, {"measure": "OLS"}, {"measure": "RD"}, {"measure": "rr"}, {"measure": ""},
       {"est": "0"}, {"est": "-2"}, {"est": ""}, {"lo": "0"}, {"lo": "-1"}, {"hi": "0"}, {"hi": "-3"},
       {"true": "0"}, {"true": "-1"}, {"lo": ""}, {"hi": ""}, {"lo": "3", "hi": "2"}, {"lo": "2.7", "hi": "1.5"},
       {"est": "3"}, {"est": "1.2"}, {"risk_inc": True, "risk_dec": True},
       {"risk_inc": True, "risk_dec": True, "s_eq_u": True}, {"risk_inc": True, "risk_dec": True, "sel_pop": True},
       {"est": "1e300", "hi": "1e301", "sel_pop": True}, {"measure": "HR", "est": "1e40", "hi": "1e41"}]
COUNTS = [{k: v} for k in ("n11", "n10", "n01", "n00") for v in ("", "-1", "1.5", "x")] + [
    {"n11": "0", "n10": "0"}, {"n01": "0", "n00": "0"},
    {"alpha": "0"}, {"alpha": "1"}, {"alpha": "-0.1"}, {"alpha": "2"}, {"alpha": "1e-300"}]
RDOPT = COUNTS + [{"n11": "5"}, {"n11": "2", "true": "-0.5"}, {"true": "0.2"}, {"true": "0.5"}, {"true": "1"}, {"true": "-1"},
                  {"n11": "10", "n10": "90"}, {"grid": "0"}, {"grid": "-0.001"}, {"n01": "0"}, {"n01": "0", "n00": "5"},
                  {"grid": "1e-9"}, {"grid": "1e-300"}, {"n11": "9007199254740993"}]
RR22 = COUNTS + [{"n11": "0"}, {"n01": "0"}]
BIAS = [{"rr": "0"}, {"rr": "-2"}, {"rr": "1"}, {"rr": "1.0"}, {"rr": ""}, {"xmax": ""}, {"xmax": "2"}, {"xmax": "1.5"},
        {"rr": "0.5", "xmax": "2"}, {"xmax": "1e308"}, {"rr": "1e-320"}]
GRAMMAR = ["1,000", "1e", "--2", "0x10", "Infinity", "NaN", "1e999", "2 3", "1_0", "e5", ".", "+", "٢"]


def test_every_refusal():
    cases = [[p, {**OKS[p], **c}] for p, cs in (("sel", SEL), ("rdopt", RDOPT), ("rr22", RR22), ("biasplot", BIAS)) for c in cs]
    for p, ks in (("sel", ("est", "lo", "hi", "true")), ("rdopt", ("n11", "true", "alpha", "grid")),
                  ("rr22", ("n00", "alpha")), ("biasplot", ("rr", "xmax"))):
        cases += [[p, {**OKS[p], k: t}] for k in ks for t in GRAMMAR]
    cases += [["multi", {}], ["toString", {}]]
    for c, out in zip(cases, run(cases)):
        assert out.get("refused"), c


def test_accepted_number_forms_and_baselines():
    cases = [[p, i] for p, i in OKS.items()]
    cases += [["biasplot", {"rr": t, "xmax": "20"}] for t in ("2", " 2 ", "+2", "2.", "2.0", "2e0", "0.2E+1", "20e-1")]
    res = run(cases)
    assert all("refused" not in o for o in res), res
    assert all(o["results"]["rr_used"] == 2 for o in res[4:])
    assert "refused" not in one("rr22", n11="1e2", n10="100.", n01="5", n00="5")


# ---------------------------------------------------------------- display rule (section 3)
def test_fmt_fixed_four_decimals():
    rng = random.Random(90105)
    xs = [s * 10 ** rng.uniform(-3.99, 5.99) for s in (1, -1) for _ in range(300)] + [0, 1, 0.05, 1.5, -2, 1e-4, 999999]
    out = [1e6, -1e6, 1e-5, 9.99e-5, 1234567, None]
    js = ("const B=require(process.argv[1]);const a=JSON.parse(require('fs').readFileSync(0,'utf8'));"
          "process.stdout.write(JSON.stringify(a.map(x=>B.fmt(x))));")
    r = subprocess.run([NODE, "-e", js, str(APP / "evalue-bias.js")], input=json.dumps(xs + out),
                       capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    got = json.loads(r.stdout)
    assert got[:len(xs)] == [f"{x:.4f}" for x in xs]
    assert got[len(xs):] == ["1.000e+6", "-1.000e+6", "1.000e-5", "9.990e-5", "1.235e+6", "\u2014"]


# ---------------------------------------------------------------- independent review of b3a5c132
def cells2(a, b, c, d):
    return {"n11": a, "n10": b, "n01": c, "n00": d}


def test_rr22_refuses_counts_that_are_not_exact():
    for c in (cells2("1e308", "1e308", "1", "1"), cells2("9007199254740993", "1", "1", "1"), cells2("1", "1", "1", "1e16")):
        for panel in ("rr22", "rdopt"):
            msg = one(panel, **c).get("refused", "")
            assert "9007199254740991" in msg and "whole" not in msg, (panel, c, msg)
    assert "refused" not in one("rr22", **cells2("9007199254740991", "1", "5", "5"))
    assert "whole" in one("rr22", **cells2("1.5", "1", "5", "5"))["refused"]


EQUAL = [(("8", "2", "5", "5"), "0.3"), (("3", "7", "1", "9"), "0.2"), (("3", "7", "1", "9"), "+2.00e-1"),
         (("3", "7", "1", "9"), "20E-2"), (("30", "70", "10", "90"), ".2"), (("5", "5", "5", "5"), "0"), (("5", "5", "5", "5"), "-0e999999999"),
         (("9007199254740991", "0", "4503599627370496", "4503599627370496"), "0.5")]


def test_rdopt_refuses_true_equal_to_rd_exactly():
    for c, t in EQUAL:
        assert "below the risk difference" in one("rdopt", **cells2(*c), true=t).get("refused", ""), (c, t)
    n = 0   # every table with margins of 10, 20 or 25 whose RD is the typed decimal
    cases = []
    for N1, N0 in ((10, 10), (20, 25), (25, 20)):
        for a in range(1, N1 + 1):
            for b in range(1, N0 + 1):
                rd = D(a) / N1 - D(b) / N0
                if rd >= 0 and rd < 1:
                    cases.append(["rdopt", {**cells2(str(a), str(N1 - a), str(b), str(N0 - b)), "true": str(rd)}])
    for c, out in zip(cases, run(cases)):
        assert "below the risk difference" in out.get("refused", ""), (c, out)
        n += 1
    assert n > 300


def test_rdopt_accepts_true_just_below_rd():
    for c, t in EQUAL[:2]:
        rd = D(t)
        for gap in ("1e-3", "1e-12", "1e-15", "1e-17", "1e-20", "1e-40"):
            out = one("rdopt", **cells2(*c), true=str(rd - D(gap)), alpha="0.9")
            assert "refused" not in out, (c, gap, out)
            assert out["results"]["bf"] >= 1 and out["results"]["e_point"] >= 1
            assert "refused" in one("rdopt", **cells2(*c), true=str(rd + D(gap)), alpha="0.9")


def test_rdopt_step_limit_is_unconditional():
    """Section 5 lists "more than 5e7 steps" with no condition on the interval."""
    wide = cells2("12", "88", "10", "90")        # interval includes 0, so no search is run
    assert "steps" in one("rdopt", **wide, grid="1e-9").get("refused", "")
    assert "steps" in one("rdopt", **wide, grid="1e-300").get("refused", "")
    assert "refused" not in one("rdopt", **wide, grid="1e-4")


def test_text_that_underflows_to_zero_is_refused():
    for panel, ok, ks in (("sel", OKS["sel"], ("est", "lo", "hi", "true")), ("rdopt", OKS["rdopt"], ("n10", "true", "alpha", "grid")),
                          ("rr22", OKS["rr22"], ("n10", "n00")), ("biasplot", OKS["biasplot"], ("rr", "xmax"))):
        for k in ks:
            for t in ("1e-400", "-1e-400", "0.0001e-400"):
                assert "too close to 0" in one(panel, **{**ok, k: t}).get("refused", ""), (panel, k, t)
    for t in ("0", "-0", "0.000", "0e-400", "0e5"):
        assert "refused" not in one("rdopt", **{**OKS["rdopt"], "true": t}), t
