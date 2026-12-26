"""transported-nma "Download R script" / "Verify in R": the generated script carries the page's
CURRENT inputs, and running it in fresh R (metafor) reproduces both league columns,
P-scores and their shifts, heterogeneity, ESS and its ratio, and achieved covariate means
(MATCH n/n) for the default example and a user dataset.
"""
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
NODE = shutil.which("node")
RSCRIPT = os.environ.get("RSCRIPT") or shutil.which("Rscript") or "C:/Program Files/R/R-4.6.0/bin/Rscript.exe"
HAVE_R = Path(RSCRIPT).exists() or shutil.which(RSCRIPT) is not None
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")

MIN_CHECKS = 28

GEN = r"""
globalThis.AlmMaCore = require('./shared/ma-core.js'); globalThis.AlmMultiplicativeNMA = require('./shared/multiplicative-nma.js');
const TN = require('./shared/transported-nma-v1.js'), R = require('./transported-nma/r-verify.js');
function mk(con, cov, target, trts, higher) { const labels = [], idx = {};
  const rows = con.map(([s, a, b, y, se]) => { if (idx[s] == null) { idx[s] = labels.length; labels.push(s); } return { trtA: a, trtB: b, yi: y, sei: se, study: idx[s], _label: s }; });
  const names = cov[0].slice(1);
  const studies = labels.map((l) => { const row = cov.find((r) => r[0] === l), c = {}; names.forEach((n, j) => (c[n] = row[j + 1])); return { label: l, cov: c }; });
  const input = { studies, rows, treatments: trts, target, higherIsBetter: higher };
  return { input, result: TN.run(input) }; }
const out = {
  default: R.buildScript(mk([["S1","A","B",0.20,0.10],["S2","A","C",0.55,0.12],["S3","B","C",0.30,0.11],["S4","A","C",0.62,0.13],["S5","B","C",0.18,0.12],["S6","A","B",0.34,0.10]],
    [["study","age"],["S1",52],["S2",55],["S3",58],["S4",71],["S5",74],["S6",76]], { age: 72 }, ["B","A","C"], true)),
  pasted: R.buildScript(mk([["T1","Placebo","Drug1",0.40,0.12],["T2","Placebo","Drug2",0.30,0.10],["T3","Drug1","Drug2",-0.08,0.14],["T4","Placebo","Drug1",0.52,0.15],
    ["T5","Placebo","Drug2",0.25,0.11],["T6","Drug1","Drug2",-0.15,0.13],["T7","Placebo","Drug1",0.35,0.10],["T8","Placebo","Drug2",0.9,0.12]],
    [["study","age","female"],["T1",60,0.4],["T2",63,0.5],["T3",58,0.45],["T4",67,0.55],["T5",70,0.6],["T6",61,0.5],["T7",55,0.35],["T8",64,0.52]],
    { age: 63, female: 0.5 }, ["Placebo","Drug1","Drug2"], false)),
};
console.log(JSON.stringify(out));
"""


def test_script_carries_the_current_inputs_not_the_example():
    s = _scripts()
    p = s["pasted"]
    assert '"Drug2"' in p and '"female"' in p and "higher_is_better <- FALSE" in p and "0.9)" in p
    assert '"S1"' not in p and "0.62" not in p
    # tau^2 must not come from rma(method = "PM") on this no-intercept contrast design: metafor
    # mean-centres yi for its Q/PM, valid only with an intercept (QE 11.32 vs the true 1.91 on the example)
    assert 'intercept = FALSE, method = "PM"' not in p and "uniroot(function(t) Qgen(t, X, y, sei) - df" in p
    for txt in s.values():
        assert "MATCH %d/%d" in txt and "MISMATCH" in txt and "MATCH 1" not in txt


def test_index_wires_the_r_controls():
    h = (ROOT / "transported-nma" / "index.html").read_text(encoding="utf-8")
    assert 'id="btn-rscript"' in h and 'id="btn-webr"' in h and 'id="r-out"' in h
    assert '<script src="../shared/webr-runner.js"></script>' in h and '<script src="r-verify.js"></script>' in h
    assert 'window.__lastTNMAInput = { studies: pcov.studies, rows: pc.rows, treatments: trts, target: target, higherIsBetter: $("f-higher").checked }' in h


def _scripts():
    r = subprocess.run([NODE, "-e", GEN], capture_output=True, text=True, timeout=60, cwd=str(ROOT))
    assert r.returncode == 0, r.stdout + r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])


def _has_metafor():
    if not HAVE_R:
        return False
    r = subprocess.run([RSCRIPT, "--vanilla", "-e", "cat(requireNamespace('metafor', quietly=TRUE))"], capture_output=True, text=True, timeout=120)
    return r.stdout.strip().endswith("TRUE")


@pytest.mark.skipif(not HAVE_R, reason="Rscript not found (set RSCRIPT)")
@pytest.mark.parametrize("case", ["default", "pasted"])
def test_script_runs_in_fresh_r_and_matches(case):
    if not _has_metafor():
        pytest.skip("metafor not installed for this Rscript (set R_LIBS)")
    s = _scripts()[case]
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "check.R"
        f.write_text(s, encoding="utf-8")
        r = subprocess.run([RSCRIPT, "--vanilla", str(f)], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, r.stdout + r.stderr
    last = [l for l in r.stdout.splitlines() if l.startswith(("MATCH", "MISMATCH"))]
    assert last and re.fullmatch(r"MATCH (\d+)/\1", last[-1]), r.stdout
    assert int(last[-1].split()[1].split("/")[0]) >= MIN_CHECKS


# F25: the former test pinned a defect (a full result after balancing failed).
# Require refusal instead; a rejected analysis has no valid R export to reproduce.
GEN_SINGULAR = GEN.split("const out = {")[0] + r"""
const con = [["S1","A","B",0.20,0.10],["S2","A","C",0.55,0.12],["S3","B","C",0.30,0.11],["S4","A","C",0.62,0.13],["S5","B","C",0.18,0.12],["S6","A","B",0.34,0.10]];
const res = {
  constant: mk(con, [["study","age","sex"],["S1",52,0.5],["S2",55,0.5],["S3",58,0.5],["S4",71,0.5],["S5",74,0.5],["S6",76,0.5]], { age: 65, sex: 0.5 }, ["B","A","C"], true),
  collinear: mk(con, [["study","age","age2"],["S1",52,104],["S2",55,110],["S3",58,116],["S4",71,142],["S5",74,148],["S6",76,152]], { age: 65, age2: 130 }, ["B","A","C"], true),
};
const out = {};
for (const k in res) out[k] = res[k].result;
console.log(JSON.stringify(out));
"""


def _singular(case):
    r = subprocess.run([NODE, "-e", GEN_SINGULAR], capture_output=True, text=True, timeout=60, cwd=str(ROOT))
    assert r.returncode == 0, r.stdout + r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])[case]


def test_singular_entropy_balancing_is_refused():
    result = _singular("collinear")
    assert result["ok"] is False
    assert "did not converge" in result["error"]


def test_constant_covariate_at_its_target_is_set_aside_not_failed():
    # A covariate with one value in every study, target equal to it: the constraint holds for any weights, so it
    # is set aside and named and the others are balanced (it used to be refused as "did not converge"). No result
    # is returned after a balancing failure (F25 stands): this fit converged on the remaining covariate.
    result = _singular("constant")
    assert result["ok"] is True
    assert result["transport"]["constantDropped"] == ["sex"]
    assert result["transport"]["covariates"] == ["age"]
    assert result["transport"]["converged"] is True
    assert abs(result["transport"]["achieved"]["age"] - 65) < 1e-9


# [B4] The tolerance was an absolute 1e-6, so it was vacuous below unit scale: with effects and SEs x1e-8 every
# effect-scale value is ~1e-8 and ANY error in it passed. It is now relative to each quantity's unit (effect units:
# the largest |effect| or SE; tau^2: its square; each covariate: its own largest |value|), never looser than 1e-6.
# The R NMA runs on the effects in those units (relative PM bracket and root tolerance) and is scaled back.
# Mutation test: an error of 1e-3 of the planted value is flagged at x1e-8 (as at x1), and the absolute 1e-6
# would have missed it (its |diff| is far below 1e-6). The unplanted scripts must still match.
GEN_SCALED = GEN.split("const out = {")[0] + r"""
const S = Number(process.argv[1]), CASE = process.argv[2], PLANT = process.argv[3];
const sc = (con) => con.map(([s, a, b, y, se]) => [s, a, b, y * S, se * S]);
const snap = CASE === "default"
  ? mk(sc([["S1","A","B",0.20,0.10],["S2","A","C",0.55,0.12],["S3","B","C",0.30,0.11],["S4","A","C",0.62,0.13],["S5","B","C",0.18,0.12],["S6","A","B",0.34,0.10]]),
    [["study","age"],["S1",52],["S2",55],["S3",58],["S4",71],["S5",74],["S6",76]], { age: 72 }, ["B","A","C"], true)
  : mk(sc([["T1","Placebo","Drug1",0.40,0.12],["T2","Placebo","Drug2",0.30,0.10],["T3","Drug1","Drug2",-0.08,0.14],["T4","Placebo","Drug1",0.52,0.15],
    ["T5","Placebo","Drug2",0.25,0.11],["T6","Drug1","Drug2",-0.15,0.13],["T7","Placebo","Drug1",0.35,0.10],["T8","Placebo","Drug2",0.9,0.12]]),
    [["study","age","female"],["T1",60,0.4],["T2",63,0.5],["T3",58,0.45],["T4",67,0.55],["T5",70,0.6],["T6",61,0.5],["T7",55,0.35],["T8",64,0.52]],
    { age: 63, female: 0.5 }, ["Placebo","Drug1","Drug2"], false);
snap.result = JSON.parse(JSON.stringify(snap.result));
if (PLANT === "effect") snap.result.transported.effects.C.estimate *= 1 + 1e-3;
if (PLANT === "tau2") snap.result.source.tau2 *= 1 + 1e-3;
for (const field of ["estimate", "ciLo", "ciHi"]) {
  if (PLANT === "source-" + field) snap.result.source.effects.A[field] *= 1 + 1e-3;
}
console.log(JSON.stringify({ s: R.buildScript(snap) }));
"""


def _run_scaled(scale, case, plant):
    r = subprocess.run([NODE, "-e", GEN_SCALED, str(scale), case, plant], capture_output=True, text=True, timeout=60, cwd=str(ROOT))
    assert r.returncode == 0, r.stdout + r.stderr
    s = json.loads(r.stdout.strip().splitlines()[-1])["s"]
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "check.R"
        f.write_text(s, encoding="utf-8")
        rr = subprocess.run([RSCRIPT, "--vanilla", str(f)], capture_output=True, text=True, timeout=300)
    assert rr.returncode == 0, rr.stdout + rr.stderr
    return rr.stdout


@pytest.mark.skipif(not HAVE_R, reason="Rscript not found (set RSCRIPT)")
@pytest.mark.parametrize("scale", ["1e-8", "1e-4", "1", "1e8"])
@pytest.mark.parametrize("case", ["default", "pasted"])
def test_unplanted_script_matches_at_every_small_scale(scale, case):
    if not _has_metafor():
        pytest.skip("metafor not installed for this Rscript (set R_LIBS)")
    out = _run_scaled(scale, case, "none")
    last = [l for l in out.splitlines() if l.startswith(("MATCH", "MISMATCH"))]
    assert last and re.fullmatch(r"MATCH (\d+)/\1", last[-1]), out


@pytest.mark.skipif(not HAVE_R, reason="Rscript not found (set RSCRIPT)")
@pytest.mark.parametrize("scale", ["1e-8", "1"])
@pytest.mark.parametrize("plant,label", [("effect", r"transported effect vs B: C "), ("tau2", r"tau\^2 source \(PM\)")])
def test_planted_error_of_1e3_relative_is_caught_at_small_scale(scale, plant, label):
    if not _has_metafor():
        pytest.skip("metafor not installed for this Rscript (set R_LIBS)")
    # the default example has tau^2 = 0 (a relative plant would not move it): plant tau^2 in the heterogeneous one
    out = _run_scaled(scale, "pasted" if plant == "tau2" else "default", plant)
    line = next((l for l in out.splitlines() if re.match(label, l)), None)
    assert line is not None and line.rstrip().endswith("MISMATCH"), out
    assert out.strip().splitlines()[-1].startswith("MISMATCH 1 of"), out
    if scale == "1e-8":   # the former absolute 1e-6 would have passed it
        assert float(re.search(r"\|diff\|=(\S+)", line).group(1)) < 1e-6, line


@pytest.mark.skipif(not HAVE_R, reason="Rscript not found (set RSCRIPT)")
@pytest.mark.parametrize("scale", ["1e-8", "1"])
@pytest.mark.parametrize("field,label", [
    ("estimate", "source effect vs B: A"),
    ("ciLo", "source 95% CI lower: A"),
    ("ciHi", "source 95% CI upper: A"),
])
def test_source_league_mutations_are_checked_in_r(scale, field, label):
    if not _has_metafor():
        pytest.skip("metafor not installed for this Rscript (set R_LIBS)")
    out = _run_scaled(scale, "default", "source-" + field)
    line = next((l for l in out.splitlines() if l.strip().startswith(label)), None)
    assert line is not None and line.rstrip().endswith("MISMATCH"), out
    assert out.strip().splitlines()[-1] == "MISMATCH 1 of 28 checks differ", out
    if scale == "1e-8":
        assert float(re.search(r"\|diff\|=(\S+)", line).group(1)) < 1e-6, line


# agy review of PR #827 (B3): tau2_pm passed uniroot tol = 4 * eps * hi with hi the INITIAL bracket. When hi >> tau2
# (very precise and very imprecise studies together, or a near-zero balancing weight inflating a transported SE),
# uniroot stopped with an absolute error far above tol_in(S_EFF^2), so R's tau2 (and everything after it) was wrong
# and the check reported a MISMATCH against a correct page. The root must be found relative to the ROOT.
GEN_AGY = GEN.split("const out = {")[0] + r"""
const out = {
  sparse_weight: mk([["S1","A","B",0,0.1],["S2","A","B",1,0.1],["S3","A","B",0.5,0.1],["S4","A","B",0.5,0.1]],
    [["study","age"],["S1",0],["S2",0],["S3",1],["S4",10]], { age: 0.01 }, ["A","B"], true),
  mixed_precision: mk([["S1","A","B",0,1e-6],["S2","A","B",1,1e-6],["S3","A","B",0.5,1.0]],
    [["study","age"],["S1",0],["S2",1],["S3",2]], { age: 1 }, ["A","B"], true),
};
for (const k in out) { if (!out[k].result.ok) throw new Error(k + " refused: " + out[k].result.error); out[k] = R.buildScript(out[k]); }
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(not HAVE_R, reason="Rscript not found (set RSCRIPT)")
@pytest.mark.parametrize("case", ["sparse_weight", "mixed_precision"])
def test_r_tau2_root_is_relative_to_the_root_not_the_bracket(case):
    if not _has_metafor():
        pytest.skip("metafor not installed for this Rscript (set R_LIBS)")
    r = subprocess.run([NODE, "-e", GEN_AGY], capture_output=True, text=True, timeout=60, cwd=str(ROOT))
    assert r.returncode == 0, r.stdout + r.stderr
    s = json.loads(r.stdout.strip().splitlines()[-1])[case]
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "check.R"
        f.write_text(s, encoding="utf-8")
        rr = subprocess.run([RSCRIPT, "--vanilla", str(f)], capture_output=True, text=True, timeout=300)
    assert rr.returncode == 0, rr.stdout + rr.stderr
    last = [l for l in rr.stdout.splitlines() if l.startswith(("MATCH", "MISMATCH"))]
    assert last and re.fullmatch(r"MATCH (\d+)/\1", last[-1]), rr.stdout


# agy review round 5 of PR #827: with a root near 0 (page tau^2 ~ 1e-61; in R, Q(t) <= df already for every
# representable t), tau2_pm halved its bracket into the subnormal range, tol = 4 * eps * hi underflowed to 0 and
# uniroot stopped with "invalid 'tol' value" -- no verdict at all. The script must run to a verdict.
# The verdict here is MISMATCH, and correctly so: the PAGE's tau^2 (1.04e-61) is wrong on this input (Q(1.04e-61) = 1,
# not df = 2; the true root is ~1e-312), because the page's bisection in _tau2_PM stops at its 200-iteration cap. That
# is pre-existing on origin/main (identical output) and outside PR #827; the R check is doing its job by flagging it.
GEN_TINY = GEN.split("const out = {")[0] + r"""
const out = { tiny_tau2: mk([["S1","A","B",0,1e-150],["S2","A","B",1e-150 * Math.SQRT2 * (1 + 1e-12),1e-150],["S3","A","B",1,1]],
  [["study","age"],["S1",50],["S2",60],["S3",70]], { age: 60 }, ["A","B"], true) };
if (!out.tiny_tau2.result.ok) throw new Error("refused: " + out.tiny_tau2.result.error);
out.tau2 = out.tiny_tau2.result.source.tau2; out.tiny_tau2 = R.buildScript(out.tiny_tau2);
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(not HAVE_R, reason="Rscript not found (set RSCRIPT)")
def test_r_tau2_root_near_zero_does_not_underflow_the_tolerance():
    if not _has_metafor():
        pytest.skip("metafor not installed for this Rscript (set R_LIBS)")
    r = subprocess.run([NODE, "-e", GEN_TINY], capture_output=True, text=True, timeout=60, cwd=str(ROOT))
    assert r.returncode == 0, r.stdout + r.stderr
    o = json.loads(r.stdout.strip().splitlines()[-1])
    assert 0 < o["tau2"] < 1e-50, o["tau2"]
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "check.R"
        f.write_text(o["tiny_tau2"], encoding="utf-8")
        rr = subprocess.run([RSCRIPT, "--vanilla", str(f)], capture_output=True, text=True, timeout=300)
    assert rr.returncode == 0, rr.stdout + rr.stderr
    assert "invalid 'tol'" not in rr.stdout + rr.stderr
    assert re.search(r"^tau\^2 source \(PM\) .*R=0 ", rr.stdout, re.M), rr.stdout   # R: root below the smallest normal
    last = [l for l in rr.stdout.splitlines() if l.startswith(("MATCH", "MISMATCH"))]
    assert last and re.fullmatch(r"MATCH (\d+)/\1|MISMATCH \d+ of \d+ checks differ", last[-1]), rr.stdout
