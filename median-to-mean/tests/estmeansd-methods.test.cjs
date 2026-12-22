// B8: metafor::conv.fivenum method = "qe", "bc", "mln" -- the estmeansd 1.0.1 methods -- in fivenum-estmeansd.js.
// References:
//  * tests/fixtures/estmeansd-ref.json, written by tests/fixtures/estmeansd-ref.R (R 4.5.1 in webR, base R): a port of
//    estmeansd 1.0.1's qe/bc/mln from its source (same starts, bounds, optimisers), which reproduces the real package's
//    deterministic numbers on pc2 (portVsPc2MaxRel), plus metafor 4.8-0's own conv.fivenum code run with its
//    estmeansd calls pointed at that port.
//  * tests/fixtures/boxcox-oracle.json: real estmeansd 1.0.1 bc.mean.sd output (avoid.mc = TRUE), already on main.
//  * tests/estmeansd-pc2-reference.test.cjs: the real estmeansd 1.0.1 numbers from pc2.
// Tolerances (relative): QE 1e-6 (observed 2.7e-7: the page runs R's L-BFGS-B, ported, on the same objective; the
// last bits of qgamma/qbeta and of R's long-double sum differ); every family's value and failure must match, and so
// must the selected family. BC 1e-9 vs the port (observed ~1e-12) and 1e-6 vs estmeansd 1.0.1 (observed 1.4e-7:
// estmeansd integrates with integrate()'s default tolerance). MLN: lambda 1e-9; location/scale = R's Nelder-Mead stop
// (the page ports R's nmmin) and mean/SD = the integral there, 1e-6 (observed 4e-11). conv.fivenum control flow
// (which rows are estimated, NA, dist attribute, errors) must match exactly.
// QE Weibull start (fixture "weibullStart": 240 skewed rows run through the port, whose nlminb is R's own): same
// family and mean/SD within 1e-3 wherever the page does not flag the row; observed 236/240 within 1e-3 (214 within
// 1e-6), and the 4 others (ill-conditioned L-BFGS-B fits that stop on last-bit differences) are all flagged.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path"), fs = require("node:fs");
const ROOT = path.resolve(__dirname, "..");
const ref = require("./fixtures/estmeansd-ref.json");
const boxcox = require("./fixtures/boxcox-oracle.json");
const TOL = { qe: 1e-6, bc: 1e-9, mln: 1e-6 };
const load = () => ({ M: require(path.join(ROOT, "fivenum-estmeansd.js")), E: require(path.join(ROOT, "fivenum-engine.js")),
  B: require(path.join(ROOT, "fivenum-batch.js")) });
const nz = v => v === null ? NaN : v;
const study = s => ({ n: s.n, min: nz(s.min), q1: nz(s.q1), median: nz(s.median), q3: nz(s.q3), max: nz(s.max) });
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test("fixture: the port reproduces estmeansd 1.0.1 on pc2, and covers every scenario, family, tie and refusal", () => {
  assert.match(ref.source, /base-R port of estmeansd 1\.0\.1.*metafor 4\.8/);
  assert.ok(ref.portVsPc2MaxRel < 1e-8, "port vs real estmeansd 1.0.1 (pc2): " + ref.portVsPc2MaxRel);
  assert.ok(ref.bcVsEstmeansd101MaxRel < 1e-6, "R reference BC vs estmeansd 1.0.1");
  for (const m of ["qe", "bc", "mln"]) {
    const ok = ref.studies.filter(s => !s[m].error);
    for (const sc of ["S1", "S2", "S3"]) assert.ok(ok.some(s => (sc === "S1" ? s.q1 === null && s.min !== null : sc === "S2" ? s.min === null : s.q1 !== null && s.min !== null)), m + " " + sc);
    assert.ok(ref.studies.some(s => s[m].error), m + " refusals");
  }
  const dists = new Set(ref.studies.filter(s => !s.qe.error).map(s => s.qe.dist));
  for (const d of ["normal", "log-normal", "gamma", "weibull", "beta"]) assert.ok(dists.has(d), "qe selects " + d + " somewhere");
  assert.ok(ref.studies.some(s => s.qe.tied && !s.qe.error && !s.bc.error), "a tied row that estmeansd estimates");
  assert.ok(ref.studies.some(s => Object.values(s.qe.S || {}).some(v => v === null)), "a family that estmeansd fails to fit");
});

for (const m of ["qe", "bc", "mln"]) test(m + ": matches the estmeansd port for " + ref.studies.length + " studies (rel " + TOL[m] + ")", () => {
  const { M } = load();
  let worst = 0;
  for (const s of ref.studies) {
    const R = s[m];
    if (R.error) { const J = M.estimate(m, study(s)); assert.ok(J.failed, s.id + " should fail (R: " + R.error + ")"); continue; }
    const J = M[m](study(s));
    const keys = m === "qe" ? ["mean", "sd"] : ["mean", "sd", "location", "scale"];
    for (const k of keys) { const e = rel(J[k], R[k]); worst = Math.max(worst, e); assert.ok(e <= TOL[m], `${s.id} ${m} ${k}: page ${J[k]} R ${R[k]} rel ${e}`); }
    if (m === "qe") {
      assert.equal(J.dist, R.dist, s.id + " selected distribution");
      for (const [k, v] of Object.entries(R.S)) {
        if (v === null) assert.ok(!(J.S[k] === J.S[k]), `${s.id} ${k}: estmeansd has no fit, page ${J.S[k]}`);
        else assert.ok(v === 0 ? Math.abs(J.S[k]) < 1e-12 : rel(J.S[k], v) <= 1e-5, `${s.id} ${k} value: page ${J.S[k]} R ${v}`);
      }
      assert.equal(J.warnings.some(w => /tied/.test(w)), R.tied, s.id + " tie warning");
    } else {
      assert.ok(R.shape === 0 ? J.shape === 0 : rel(J.shape, R.shape) <= 1e-9, `${s.id} lambda: page ${J.shape} R ${R.shape}`);
      if (m === "mln") for (const k of ["location", "scale"]) assert.ok(rel(J[k], R["nm." + k]) <= 1e-9, `${s.id} vs R's Nelder-Mead ${k}`);
      if (m === "bc") for (const k of ["mean", "sd"]) assert.ok(rel(J[k], R["mc." + k]) <= 1e-2 || J.shape <= 0.01, `${s.id} bc vs E[Monte Carlo] ${k}`);
    }
  }
  console.log(`# ${m}: max relative difference from the estmeansd port ${worst.toExponential(2)}`);
});

test("bc reproduces real estmeansd 1.0.1 bc.mean.sd output (boxcox-oracle.json, avoid.mc = TRUE) to 1e-6", () => {
  const { M } = load();
  let worst = 0, n = 0;
  for (const c of boxcox) {
    const i = c.input, s = { n: i.n, min: i["min.val"] ?? NaN, q1: i["q1.val"] ?? NaN, median: i["med.val"], q3: i["q3.val"] ?? NaN, max: i["max.val"] ?? NaN };
    if (c.result.error) { assert.throws(() => M.bc(s), Error, c.id); continue; }
    const r = M.bc(s);
    for (const [a, b] of [["mean", "est.mean"], ["sd", "est.sd"], ["location", "location"], ["scale", "scale"], ["shape", "shape"]]) {
      const want = c.result[b], e = want === 0 ? Math.abs(r[a]) : rel(r[a], want);
      worst = Math.max(worst, e); n++;
      assert.ok(e <= 1e-6, `${c.id} ${a}: page ${r[a]} estmeansd ${want} rel ${e}`);
    }
  }
  console.log(`# bc vs estmeansd 1.0.1: ${n} values, max relative difference ${worst.toExponential(2)}`);
});

test("conv.fivenum with qe/bc/mln: per-row estimates, NA, skewness flags and dist attribute as metafor's own control flow", () => {
  const { E } = load();
  const tolOf = m => TOL[m] * 10;
  for (const run of ref.conv) {
    const D = run.data === "mixed" ? [
      { min: 1, q1: 3, median: 5, q3: 9, max: 41, n: 84 }, { q1: 4.2, median: 11.5, q3: 38, n: 212 }, { min: 19, median: 46, max: 79, n: 57 },
      { min: 1, q1: 2, median: 3, q3: 4, max: 5, n: 4 }, { q1: 2, median: 3, max: 9, n: 50 }, { min: 0.4, median: 2.2, max: 19.5, n: 10 },
      { min: 1, max: 6, n: 40 }, { min: 0.02, median: 0.21, max: 0.64, n: 40 }] : [
      { min: -10, median: -8, max: 30, n: 20 }, { min: 0.4, median: 2.2, max: 19.5, n: 10 }, { min: 1.2, median: 5.1, max: 9.3, n: 30 },
      { min: 0.4, median: 2.2, max: 19.5, n: 10 }, { min: -9, median: 0.1, max: 9.4, n: 30 }];
    const what = `${run.data} ${run.method} test=${run.test}`;
    if (run.error) { assert.throws(() => E.convFivenum(D, { method: run.method, test: run.test }), e => e.message === run.error, what); continue; }
    const res = E.convFivenum(D, { method: run.method, test: run.test });
    run.rows.forEach((r, i) => {
      const o = res.rows[i];
      for (const k of ["mean", "sd"]) {
        if (r[k] === null) assert.ok(o[k] !== o[k], `${what} ${r.id} ${k}: R NA, page ${o[k]}`);
        else assert.ok(rel(o[k], r[k]) <= tolOf(run.method), `${what} ${r.id} ${k}: page ${o[k]} R ${r[k]}`);
      }
      for (const k of ["tval", "crit"]) {
        if (r[k] === null) assert.ok(o[k] !== o[k], `${what} ${r.id} ${k}`);
        else assert.ok(Math.abs(o[k] - r[k]) <= 1e-12 * Math.max(1, Math.abs(r[k])), `${what} ${r.id} ${k}`);
      }
      assert.equal(o.sig, r.sig, `${what} ${r.id} sig`);
      assert.equal(o.dist, r.dist, `${what} ${r.id} dist`);
    });
  }
  assert.throws(() => E.convFivenum([{ min: 1, median: 3, max: 9, n: 20 }], { method: ["qe", "luo/wan/shi"] }), e => e.message === ref.convErrors.mismatch);
  assert.throws(() => E.convFivenum([{ min: 1, median: 3, max: 9, n: 20 }], { method: ["default", "mln"] }), /same 'method'/);
  assert.throws(() => E.convFivenum([{ min: 1, median: 3, max: 9, n: 20 }, { min: 0, median: 4, max: 9, n: 20 }], { method: "bc" }),
    e => e.message === ref.convErrors.nonpositive);
});

test("panel: qe/bc/mln options, paired selects, notes, CSV and R check script", () => {
  const { B } = load();
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  for (const m of ["qe", "bc", "mln"]) assert.equal((html.match(new RegExp('<option value="' + m + '"', "g")) || []).length, 2, m + " in both selects");
  assert.ok(html.indexOf('src="fivenum-estmeansd.js"') >= 0 && html.indexOf('src="fivenum-estmeansd.js"') < html.indexOf('src="fivenum-batch.js"'));
  const p = B.parseStudies("study,n,min,q1,median,q3,max\nLOS,84,1,3,5,9,41\nCRP,212,,4.2,11.5,38,\nNoMedian,40,1,,,,6\nNeg,20,-10,,-8,,30");
  const q = B.analyse(p.studies, { meanMethod: "qe", sdMethod: "qe", test: true });
  assert.equal(q.test, false);
  assert.equal(q.rows[0].dist, "lnorm"); assert.match(q.rows[0].notes.join(" "), /qe selected the log-normal distribution/);
  assert.ok(Number.isFinite(q.rows[0].mean) && q.rows[0].sig === true, "estimated although significantly skewed (conv.fivenum sets test = FALSE)");
  assert.equal(q.rows[2].dist, "NA"); assert.match(q.rows[2].notes.join(" "), /estmeansd qe\.mean\.sd fails here/);
  assert.ok(q.rows[3].mean !== q.rows[3].mean); assert.match(q.rows[3].notes.join(" "), /negative value: conv\.fivenum applies the skewness test/);
  const b = B.analyse(p.studies.slice(0, 2), { meanMethod: "bc", sdMethod: "bc" });
  assert.match(b.rows[0].notes.join(" "), /Box-Cox lambda/);
  const nb = B.analyse(p.studies, { meanMethod: "mln", sdMethod: "mln" });
  assert.match(nb.rows[3].notes.join(" "), /Refused: Cannot use method with non-positive values/);
  assert.throws(() => B.analyse(p.studies, { meanMethod: "qe", sdMethod: "default" }), /same 'method'/);
  const s = B.rScript(b);
  assert.match(s, /method = c\("bc", "bc"\), test = TRUE, transf = TRUE, seed = 1234\)/);
  assert.match(s, /bc\.mean\.sd, c\(d\$args, list\(avoid\.mc = TRUE\)\)/);
  assert.match(s, /dist <- c\("norm", "norm"\)/);
  assert.match(B.rScript(q), /selected distribution/);
  assert.match(B.toCSV(q), /"LOS",84,1,3,5,9,41,3,lnorm,7\.66/);
});

test("qe Weibull start: estmeansd's nlminb outcome (warn -> start.val, root, start.val + 1) on 240 skewed rows of the port", () => {
  const { M } = load();
  let within = 0, tight = 0, flaggedOff = 0;
  for (const s of ref.weibullStart) {
    const R = s.qe, J = M.estimate("qe", study(s));
    if (R.error) { assert.ok(J.failed, "should fail: " + R.error); continue; }
    const flagged = J.weibullStartUncertain || J.pathSensitive;
    const e = J.dist !== R.dist ? Infinity : Math.max(rel(J.mean, R.mean), rel(J.sd, R.sd));
    if (e <= 1e-3) within++; else { assert.ok(flagged, `${JSON.stringify(s)}: page ${J.dist} ${J.mean} differs from R ${R.dist} ${R.mean} without a flag`); flaggedOff++; }
    if (e <= 1e-6) tight++;
    if (!J.weibullStart.unstable) assert.ok(rel(J.weibullStart.value, R.ks) <= 1e-6, "stable band: start " + J.weibullStart.value + " vs R " + R.ks);
  }
  console.log(`# qe Weibull-start rows: ${within}/${ref.weibullStart.length} within 1e-3 (${tight} within 1e-6); ${flaggedOff} beyond, all flagged`);
  assert.ok(within >= 230, String(within));
});

test("fivenum-weibull-start.js embeds the table that tests/fixtures/weibull-start-nlminb.R generated", () => {
  const gen = fs.readFileSync(path.join(__dirname, "fixtures", "weibull-start-table.js"), "utf8").trim();
  const page = fs.readFileSync(path.join(ROOT, "fivenum-weibull-start.js"), "utf8");
  assert.ok(page.includes(gen), "the page's table differs from the generated one");
  const W = require(path.join(ROOT, "fivenum-weibull-start.js"));
  assert.equal(W.UB.length, W.CODE.length);
  for (let i = 1; i < W.UB.length; i++) assert.ok(W.UB[i] > W.UB[i - 1]);
  // pc2 round 4: SD/mean 3.507 (log10 0.545) is in a stable band where nlminb warns
  assert.deepEqual(W.classes(238.131812909297 / 67.8948812580694), { list: ["W"], unstable: false });
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.ok(html.indexOf('src="fivenum-weibull-start.js"') >= 0 && html.indexOf('src="fivenum-weibull-start.js"') < html.indexOf('src="fivenum-estmeansd.js"'));
});

test("QE gamma fits stop where R's do (estmeansd 1.0.1), and say R may differ slightly", () => {
  const QE = require("../fivenum-estmeansd.js").qe;
  for (const [s, mean, sd] of [[{ min: 21.1, median: 122, max: 412, n: 50 }, 149.27648, 97.58062],
    [{ min: 1590, q1: 1890, median: 2030, q3: 2200, max: 2570, n: 100 }, 2046.3855, 210.7819],
    [{ min: 3.18, median: 31.4, max: 137, n: 250 }, 37.32019, 25.16068]]) {
    const r = QE(s);
    assert.equal(r.dist, "gamma");
    assert.ok(Math.abs(r.mean / mean - 1) < 1e-6 && Math.abs(r.sd / sd - 1) < 1e-6, `${r.mean} / ${r.sd}`);
    assert.match(r.warnings.join(), /gamma fit: R's .* can differ by about 0\.1%/);
  }
});

// API second opinion on #880 @a4a8a8b1.
// (1) A row whose QE fit is path-sensitive (perturbing the last bits changes the result) got only a row note: no
// unreliable styling on Mean/SD and no mention in the status warning. n = 772, 1.397 / 8.512 / 2890: page 55.31,
// R (estmeansd, pc2 fixture) 45.62.
test("API review #880: a path-sensitive QE row is marked unreliable, like the other R-path flags", () => {
  const { M, B } = load();
  const s = { n: 772, min: 1.397, q1: NaN, median: 8.512, q3: NaN, max: 2890 };
  assert.ok(M.estimate("qe", s).pathSensitive, "control: the fit is path-sensitive");
  const res = B.analyse(B.parseStudies("study,n,min,q1,median,q3,max\nPS,772,1.397,,8.512,,2890").studies, { meanMethod: "qe", sdMethod: "qe" });
  assert.equal(res.rows[0].unreliable, true);
});
// (2) R evaluates n^0.55 and (mean/SD)^1.086 with the double exponents 0.55 and 1.086 (C pow()), not the exact
// rationals 11/20 and 543/500. Reference values printed by R 4.6.0 (ucrt) with sprintf("%.17g"): the Luo S3 mean
// 2.2/(2.2 + n^0.75), 0.72/n^0.55 for X = 1, 3, 5, 9, 41, and (10/SD)^1.086 for SDs whose Weibull start is start.val.
test("API review #880: n^0.55 and (mean/SD)^1.086 equal R's pow() with the double exponent", () => {
  const { M } = load();
  const X = [1, 3, 5, 9, 41];
  for (const [n, R] of [[5, 11.752450695281647], [10, 9.9963913528328021], [20, 8.5809361843684204], [37, 7.6474502306584169],
    [50, 7.2922163688788553], [100, 6.6835271825458786], [123, 6.5484317921056494], [250, 6.2063906107664515],
    [500, 6.0025164855302435], [1000, 5.8794064124106242], [2500, 5.7892070418749633], [10000, 5.7305798371137548]])
    assert.equal(M.luoMean(X, n, "S3"), R, "Luo S3 mean, n = " + n);
  for (const [sh, R] of [[28.183829312644537, 0.32456374062026533], [31.622776601683796, 0.286417796990658],
    [44.66835921509632, 0.19683394644420504], [60.25595860743578, 0.1422066808607668], [97.72372209558107, 0.08411239516107467]]) {
    const s = M.weibullShapeStarts(10, sh);
    assert.ok(/^[WS]$/.test(s.classes[0]), "control: start.val is used for SD " + sh);
    assert.equal(s.list[0], R, "(10/" + sh + ")^1.086");
  }
});
