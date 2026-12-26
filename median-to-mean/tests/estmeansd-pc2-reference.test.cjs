// The estmeansd methods (fivenum-estmeansd.js) against numbers from the REAL estmeansd 1.0.1 (metaBLUE 1.0.0),
// run on pc2 (Mahmood's PC, R 4.6.0, 9 Dec 2026, set.seed(1234) before each call). Only the deterministic outputs
// are compared tightly: QE (all of it: per-family objective values, which families fail, selected family, mean, SD),
// BC with avoid.mc = TRUE, and MLN's lambda and location/scale (R's Nelder-Mead, which the page ports: 1e-9).
// Monte Carlo outputs (MLN mean/SD, a 10,000-draw Monte Carlo) carry R's own simulation error and are compared only
// loosely (5%); BC's default (n + 1000 draws, a different approximation from avoid.mc = TRUE) likewise.
// On f33db325 (the PR head before this fix) QE used other bounds / starts / a multi-start optimiser, MLN maximised a
// different likelihood (with Jacobian) over lambda in [0, 3], and tied quantiles were refused, so these tests fail.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "..");
const M = require(path.join(ROOT, "fivenum-estmeansd.js"));
const B = require(path.join(ROOT, "fivenum-batch.js"));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

// estmeansd 1.0.1 on pc2: inputs, QE values (normal, log-normal, gamma, Weibull, beta; null = estmeansd returned no
// fit), QE / BC avoid.mc / BC default (MC) / MLN (MC) mean and SD, BC and MLN location / scale / lambda.
const PC2 = [
  { id: "q 3/4/5", s: { n: 100, q1: 3, median: 4, q3: 5 },
    qe: { dist: "normal", mean: 4, sd: 1.48260221851, values: [0, 0.0103073845409, 0.00471502682508, 4.22205519242e-05, 50] },
    bc: { mean: 3.99999991691, sd: 1.45674416769, location: 3.00000110619, scale: 1.50441072965, shape: 1.00000041995 },
    bcMC: { mean: 3.98275238197, sd: 1.40368808477 },
    mln: { mean: 4.17158356949, sd: 1.59170216693, location: 1.35879521684, scale: 0.373440768697, shape: 0.000661069613519 } },
  { id: "q -100/1/100", s: { n: 100, q1: -100, median: 1, q3: 100 },
    qe: { dist: "normal", mean: 0.333333333191, sd: 50, values: [8785.55377834, null, null, null, null] } },
  { id: "1/5/20", s: { n: 50, min: 1, median: 5, max: 20 },
    qe: { dist: "log-normal", mean: 6.19776322498, sd: 4.79538490907, values: [20.166666666667, 0.050052389162, 0.281177607423, null, null] },
    bc: { mean: 6.05072829849, sd: 4.19944098966, location: 1.74595183004, scale: 0.778289442484, shape: 0.0998342417631 },
    bcMC: { mean: 5.91648737108, sd: 4.13518749355 },
    mln: { mean: 6.03237876234, sd: 4.46537258189, location: 1.57636713726, scale: 0.668739337039, shape: 0.000661069613519 } },
  { id: "2/4/5/7/15", s: { n: 80, min: 2, q1: 4, median: 5, q3: 7, max: 15 },
    qe: { dist: "log-normal", mean: 5.80899307375, sd: 2.89442995771, values: [12.581339619416, 0.146605404771, 1.298140006476, null, null] },
    bc: { mean: 5.69939518423, sd: 2.50009365796, location: 1.65236674082, scale: 0.419507616995, shape: 0 },
    bcMC: { mean: 5.60390657967, sd: 2.45731057623 },
    mln: { mean: 5.6528294964, sd: 2.41952710074, location: 1.6465902195, scale: 0.415465079732, shape: 0.000661069613519 } }];
const FAM = ["normal", "log-normal", "gamma", "weibull", "beta"];
const full = s => Object.assign({ min: NaN, q1: NaN, q3: NaN, max: NaN }, s);

test("QE reproduces estmeansd 1.0.1: family values (and failures), selected family, mean and SD (rel 1e-6)", () => {
  for (const c of PC2) {
    const r = M.qe(full(c.s));
    assert.equal(r.dist, c.qe.dist, c.id + " selected family");
    assert.ok(rel(r.mean, c.qe.mean) <= 1e-6, `${c.id} mean ${r.mean} vs ${c.qe.mean}`);
    assert.ok(rel(r.sd, c.qe.sd) <= 1e-6, `${c.id} sd ${r.sd} vs ${c.qe.sd}`);
    c.qe.values.forEach((v, i) => {
      const got = r.S[FAM[i]];
      if (v === null) assert.ok(got === undefined || got !== got, `${c.id} ${FAM[i]}: estmeansd has no fit, page ${got}`);
      else assert.ok(v === 0 ? Math.abs(got) < 1e-12 : rel(got, v) <= 1e-6, `${c.id} ${FAM[i]} value ${got} vs ${v}`);
    });
  }
});

test("QE: negative quantiles fit the normal only, with estmeansd's bounds (mu in [q1, q3], sigma <= 50)", () => {
  const r = M.qe(full({ n: 100, q1: -100, median: 1, q3: 100 }));
  assert.equal(r.dist, "normal");
  assert.ok(Math.abs(r.mean - 1 / 3) < 1e-6 && r.sd === 50, `${r.mean} / ${r.sd}`);
  assert.deepEqual(Object.keys(r.S), ["normal"]);
});

test("BC is estmeansd's avoid.mc = TRUE branch: mean, SD, location, scale, lambda (rel 1e-6)", () => {
  for (const c of PC2.filter(c => c.bc)) {
    const r = M.bc(full(c.s));
    for (const k of ["mean", "sd", "location", "scale", "shape"]) {
      const w = c.bc[k], e = w === 0 ? Math.abs(r[k]) : rel(r[k], w);
      assert.ok(e <= 1e-6, `${c.id} bc ${k}: page ${r[k]} estmeansd ${w}`);
    }
    // estmeansd's default draws n + 1000 normals (a different estimator; close for these well-behaved rows only)
    for (const k of ["mean", "sd"]) assert.ok(rel(r[k], c.bcMC[k]) <= 0.05, `${c.id} bc default (MC) ${k}: page ${r[k]} R ${c.bcMC[k]}`);
  }
});

test("MLN follows estmeansd: lambda from optimize(c(0, 10), tol = 0.001) exactly; location/scale = R's Nelder-Mead (1e-9)", () => {
  for (const c of PC2.filter(c => c.mln)) {
    const r = M.mln(full(c.s));
    assert.ok(rel(r.shape, c.mln.shape) <= 1e-9, `${c.id} lambda: page ${r.shape} estmeansd ${c.mln.shape}`);
    for (const k of ["location", "scale"]) assert.ok(rel(r[k], c.mln[k]) <= 1e-9, `${c.id} mln ${k}: page ${r[k]} estmeansd ${c.mln[k]}`);
    // estmeansd's mean/SD are a 10,000-draw Monte Carlo of the truncated back-transform; the page integrates it.
    for (const k of ["mean", "sd"]) assert.ok(rel(r[k], c.mln[k]) <= 0.05, `${c.id} mln (MC) ${k}: page ${r[k]} estmeansd ${c.mln[k]}`);
  }
});

// estmeansd 1.0.1 on pc2 (R 4.6.0, 9 Dec 2026), rows with a quantile of 0. BC (avoid.mc = TRUE) and MLN estimate them:
// for BC the Box-Cox symmetry criterion is NaN at lambda <= 0 (0^lambda), which R's optimize() replaces by DBL_MAX
// ("NA/NaN replaced by maximum positive value") and carries on; for MLN (0^lambda - 1) / lambda is finite on (0, 10).
// (metafor's conv.fivenum still stops on these rows with "Cannot use method with non-positive values": tested below.)
const ZERO = [
  { id: "zero-min", s: { n: 45, min: 0, median: 3, max: 14 },
    bc: { mean: 3.70081957864, sd: 2.95525013051, location: 1.4210011162, scale: 1.65414962736, shape: 0.449953205559 },
    mln: { mean: 3.70236839213, sd: 2.96519260774, location: 1.39827330051, scale: 1.64612088187, shape: 0.438136292322 } },
  { id: "zero-min-S3", s: { n: 45, min: 0, q1: 1, median: 3, q3: 6, max: 14 },
    bc: { mean: 3.74616956937, sd: 3.12222287844, location: 1.40316512124, scale: 1.8887827724, shape: 0.454858911626 },
    mln: { mean: 3.77107805469, sd: 3.33363897686, location: 1.28514329657, scale: 1.74719771834, shape: 0.393188882978 } }];

test("zero quantile: BC (avoid.mc = TRUE) reproduces estmeansd 1.0.1 on pc2 (rel 1e-6), lambda <= 0 treated as R's optimize() does", () => {
  for (const c of ZERO) {
    const r = M.estimate("bc", full(c.s));
    assert.ok(!r.failed, c.id + " bc should estimate, as estmeansd does: " + r.failed);
    for (const k of ["mean", "sd", "location", "scale", "shape"])
      assert.ok(rel(r[k], c.bc[k]) <= 1e-6, `${c.id} bc ${k}: page ${r[k]} estmeansd ${c.bc[k]}`);
  }
});

test("zero quantile: MLN estimates as estmeansd 1.0.1 on pc2: lambda exact, location/scale 1e-9, mean/SD (MC) 5%", () => {
  for (const c of ZERO) {
    const r = M.estimate("mln", full(c.s));
    assert.ok(!r.failed, c.id + " mln should estimate, as estmeansd does: " + r.failed);
    assert.ok(rel(r.shape, c.mln.shape) <= 1e-9, `${c.id} lambda: page ${r.shape} estmeansd ${c.mln.shape}`);
    for (const k of ["location", "scale"]) assert.ok(rel(r[k], c.mln[k]) <= 1e-9, `${c.id} mln ${k}: page ${r[k]} estmeansd ${c.mln[k]}`);
    for (const k of ["mean", "sd"]) assert.ok(rel(r[k], c.mln[k]) <= 0.05, `${c.id} mln (MC) ${k}: page ${r[k]} estmeansd ${c.mln[k]}`);
  }
});

test("zero quantile: the conv.fivenum route still stops for bc / mln, as metafor does", () => {
  const E = require(path.join(ROOT, "fivenum-engine.js"));
  for (const m of ["bc", "mln"]) for (const z of ZERO)
    assert.throws(() => E.convFivenum([Object.assign({}, z.s)], { method: m }),
      e => e.message === "Cannot use method with non-positive values (found in row 1).", m + " " + z.id);
});

test("tied quantiles: QE and BC estimate with a warning, as estmeansd; MLN fails where R's Nelder-Mead cannot start", () => {
  const s = full({ n: 60, q1: 4, median: 4, q3: 9 });
  for (const m of ["qe", "bc"]) {
    const r = M.estimate(m, s);
    assert.ok(!r.failed, m + " should estimate tied quantiles: " + r.failed);
    assert.ok(Number.isFinite(r.mean) && Number.isFinite(r.sd), m + " finite");
    assert.match((r.warnings || []).join(" "), /tied/i, m + " warns about the tie");
  }
  // q1 = median puts log(0) into estmeansd's MLN likelihood at the Luo/Wan start: optim() stops with this error
  assert.equal(M.estimate("mln", s).failed, "function cannot be evaluated at initial parameters");
});

test("downloadable R check: conv.fivenum gets the input dist (never the fitted family) and estmeansd's own arguments", () => {
  const p = B.parseStudies("study,n,min,q1,median,q3,max\nLOS,84,1,3,5,9,41\nCRP,212,,4.2,11.5,38,\nEF,120,0.18,0.35,0.45,0.55,0.72");
  for (const m of ["qe", "bc", "mln"]) {
    const res = B.analyse(p.studies, { meanMethod: m, sdMethod: m });
    const sc = B.rScript(res);
    const distLine = sc.split("\n").find(l => l.startsWith("dist <- "));
    assert.match(distLine, /^dist <- c\("norm", "norm", "norm"\)/, m + ": the input dist, never a fitted family: " + distLine);
    assert.match(sc, /conv\.fivenum\([^)]*dist = dist,/, m + ": conv.fivenum gets that dist");
    assert.match(sc, new RegExp("method = c\\(\"" + m + "\", \"" + m + "\"\\)"));
  }
  const q = B.rScript(B.analyse(p.studies, { meanMethod: "qe", sdMethod: "qe" }));
  assert.match(q, /attr\(res\$mean, "dist"\)/, "qe: the selected family is compared, not passed in");
  const b = B.rScript(B.analyse(p.studies, { meanMethod: "bc", sdMethod: "bc" }));
  assert.match(b, /estmeansd::bc\.mean\.sd, c\(d\$args, list\(avoid\.mc = TRUE\)\)/, "bc: the deterministic avoid.mc = TRUE branch is checked tightly");
});

test("the three QE rows the earlier pc2 run of f33db325 flagged now give estmeansd's answers (6 digits printed there)", () => {
  // pc2, estmeansd 1.0.1: age-S3 selects Weibull 47.1512 / 15.0199; left-skew mean 52; troponin SD 800.673.
  const age = M.qe(full({ n: 57, min: 19, q1: 35, median: 46, q3: 58, max: 79 }));
  assert.equal(age.dist, "weibull");
  assert.ok(rel(age.mean, 47.1512) < 5e-6 && rel(age.sd, 15.0199) < 5e-6, `${age.mean} / ${age.sd}`);
  assert.ok(age.par[1] > 50, "Weibull scale above the old cap of 50 (estmeansd allows 100): " + age.par[1]);
  const ls = M.qe(full({ n: 60, min: 10, q1: 52, median: 61, q3: 66, max: 70 }));
  assert.ok(rel(ls.mean, 52) < 5e-6, String(ls.mean));
  const tr = M.qe(full({ n: 96, min: 3, q1: 12, median: 41, q3: 160, max: 2400 }));
  assert.ok(rel(tr.sd, 800.673) < 5e-6, String(tr.sd));
});

test("the pc2 check script exits with a non-zero status when any check fails (it printed SOME CHECKS FAILED and exited 0)", () => {
  const src = require("node:fs").readFileSync(path.join(__dirname, "estmeansd-pc2-check.R"), "utf8");
  const tail = src.slice(src.lastIndexOf("SOME CHECKS FAILED"));
  assert.match(tail, /quit\(status = 1\)/);
});

// ---- Round 4: estmeansd 1.0.1 on pc2 (R 4.6.0, 10 Dec 2026, set.seed(1234)). These failed on 2632fc79.
const R4 = {
  skew: { n: 100, min: 0.0122, median: 1.22, max: 1190 },
  // (a) qe.mean.sd: nlminb for the Weibull shape start warns "NA/NaN function evaluation", so estmeansd starts from
  //     start.val = (mean.hat/sd.hat)^1.086 = 0.25594774152588 and selects the Weibull. Fit values (normal, log-normal,
  //     gamma, Weibull; beta dropped: qbeta warned "not accurate"); three fits end with optim code 52.
  qe: { dist: "weibull", mean: 63.789533831068, sd: 485.760827645748, start: 0.25594774152588,
    values: [693317.017065378, 1.58705084801631, 1.28753314708406, 0.348439917935987, null],
    par: { weibull: [0.258736273114882, 3.25084055587439], gamma: [0.079845836273365, 0.00118941692494135], "log-normal": [0.908161103318565, 2.6537496157446] } },
  // (b) bc.mean.sd: lambda -0.0709 floored to 0; avoid.mc = TRUE vs the default (Monte Carlo) estimator
  bc: { mean: 19.4763987037058, sd: 272.908811283704, location: 0.326729017533307, scale: 2.29890164735999, shape: 0 },
  bcDefault: { mean: 16.6288091257627, sd: 95.8952076461363 },
  // (c) mln.mean.sd, q1 0.1 / median 0.2 / q3 0.4, n = 20: degenerate fit; Monte Carlo 0.354152958488346 / 0.0310905348824694;
  //     exact integral at estmeansd's own fit 0.353994294588452 / 0.0315091568649405
  mlnIn: { n: 20, q1: 0.1, median: 0.2, q3: 0.4 },
  mln: { location: -0.10000264653419, scale: 7.86947246653597e-06, shape: 9.99933893038648, loglik: -13.9894182322161, counts: 121,
    mean: 0.353994294588452, sd: 0.0315091568649405, mcMean: 0.354152958488346 } };

test("round 4 (a): QE uses estmeansd's start.val when its nlminb Weibull-start search warns, and selects the Weibull (pc2)", () => {
  const r = M.qe(full(R4.skew));
  assert.equal(r.dist, R4.qe.dist, "selected family (2632fc79: gamma 67.13 / 237.57)");
  assert.ok(rel(r.weibullStart.value, R4.qe.start) <= 1e-12, "Weibull shape start = start.val: " + r.weibullStart.value);
  assert.equal(r.weibullStart.cls, "W");
  // achieved ~1e-12 (R's L-BFGS-B path is reproduced, line-search failures included); required 1e-6
  assert.ok(rel(r.mean, R4.qe.mean) <= 1e-6 && rel(r.sd, R4.qe.sd) <= 1e-6, `${r.mean} / ${r.sd}`);
  R4.qe.values.forEach((v, i) => {
    const got = r.S[FAM[i]];
    if (v === null) assert.ok(!(got === got), FAM[i] + " has no fit in estmeansd (qbeta warning)");
    else assert.ok(rel(got, v) <= 1e-6, `${FAM[i]} value ${got} vs ${v}`);
  });
  for (const [k, p] of Object.entries(R4.qe.par)) if (k === r.dist) p.forEach((v, i) => assert.ok(rel(r.par[i], v) <= 1e-6, k + " par"));
  assert.ok(!r.weibullStartUncertain && !r.pathSensitive, "no uncertainty flag on this row");
});

test("round 4 (b): BC is labelled as estmeansd's avoid.mc = TRUE branch, a different approximation from conv.fivenum's default", () => {
  const r = M.bc(full(R4.skew));
  for (const k of ["mean", "sd", "location", "scale"]) assert.ok(rel(r[k], R4.bc[k]) <= 1e-6, `bc ${k}: ${r[k]} vs ${R4.bc[k]}`);
  assert.equal(r.shape, 0);
  assert.ok(rel(r.sd, R4.bcDefault.sd) > 1, "the default estimator's SD (95.9) is not this value plus noise");
  const fs = require("node:fs");
  const texts = { "index.html": fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), "README.md": fs.readFileSync(path.join(ROOT, "README.md"), "utf8"),
    "fivenum-batch.js": fs.readFileSync(path.join(ROOT, "fivenum-batch.js"), "utf8"), "fivenum-estmeansd.js": fs.readFileSync(path.join(ROOT, "fivenum-estmeansd.js"), "utf8") };
  for (const [f, t] of Object.entries(texts)) {
    assert.doesNotMatch(t, /differ[^.]{0,60}(by|from it by) simulation noise/i, f + ": BC default is not 'simulation noise' of avoid.mc");
    assert.match(t, /different approximation/, f + " says the default is a different approximation");
  }
  const p = B.parseStudies("study,n,min,median,max\nskew,100,0.0122,1.22,1190");
  const row = B.analyse(p.studies, { meanMethod: "bc", sdMethod: "bc" }).rows[0];
  assert.match(row.notes.join(" "), /avoid\.mc = TRUE.*different approximation/);
});

test("round 4 (c): degenerate MLN fit -- page matches the exact integral at estmeansd's own fit (pc2) and warns visibly", () => {
  const r = M.mln(full(R4.mlnIn));
  assert.ok(rel(r.shape, R4.mln.shape) <= 1e-9, "lambda " + r.shape);
  assert.ok(rel(r.location, R4.mln.location) <= 1e-9 && rel(r.scale, R4.mln.scale) <= 1e-9, `R's Nelder-Mead stop: ${r.location} / ${r.scale}`);
  assert.equal(r.nmCounts, R4.mln.counts, "same number of Nelder-Mead evaluations as R");
  // achieved ~1e-11 (2632fc79: 0.3460, rel 2.3e-2); required 1e-3
  assert.ok(rel(r.mean, R4.mln.mean) <= 1e-6, `mean ${r.mean} vs integral ${R4.mln.mean}`);
  assert.ok(rel(r.sd, R4.mln.sd) <= 1e-6, `sd ${r.sd} vs integral ${R4.mln.sd}`);
  assert.ok(rel(r.mean, R4.mln.mcMean) <= 5e-3, "and within Monte Carlo error of the package's own 0.35415");
  assert.equal(r.degenerate, true);
  assert.match(r.warnings.join(" "), /degenerate MLN fit.*upper end of estmeansd's search interval.*not a reliable estimate/);
  assert.equal(M.mln(full({ n: 100, q1: 3, median: 4, q3: 5 })).degenerate, false, "an ordinary fit is not flagged");
  const p = B.parseStudies("study,n,q1,median,q3\ndegenerate,20,0.1,0.2,0.4\nordinary,100,3,4,5");
  const res = B.analyse(p.studies, { meanMethod: "mln", sdMethod: "mln" });
  assert.deepEqual(res.rows.map(x => x.unreliable), [true, false]);
  assert.match(res.rows[0].notes.join(" "), /degenerate MLN fit/);
});

test("round 4: the R check script for pc2 checks these three inputs by name", () => {
  const src = require("node:fs").readFileSync(path.join(__dirname, "estmeansd-pc2-check.R"), "utf8");
  for (const id of ["pc2-r4-skew-S1", "pc2-r4-mln-degenerate"]) assert.match(src, new RegExp('r4\\("' + id + '"\\)'));
  for (const k of ["(a) qe mean", "(b) bc avoid.mc mean", "(c) mln mean vs integral"]) assert.ok(src.includes(k), k);
  const ref = require("./fixtures/estmeansd-ref.json");
  for (const id of ["pc2-r4-skew-S1", "pc2-r4-mln-degenerate"]) assert.ok(ref.studies.some(s => s.id === id), id + " in the fixture");
});
