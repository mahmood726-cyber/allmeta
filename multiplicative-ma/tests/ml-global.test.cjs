// multiplicative-ma: the ML tau2 estimator must return the GLOBAL maximum of the ML profile log-likelihood.
// Review p29rev (P1): shared/ma-core.js tau2ML (fixed point + {PM, DL, 0} candidates) can stop at a local optimum;
// in 32 of 20,000 adversarial datasets (search2.cjs, seed 777) the page's ML was below the global maximum (worst
// "mlrev": page tau2 = 0, global maximum tau2 ~ 3.691). ma-core.js is an emailed file and is not modified; the page
// uses its own certified search (re-options.js tau2ML) and passes the result to pool() as a tau2 override.
// References, per case (fixtures/ml-global-ref.json from fixtures/ml-global-ref.R, R 4.6.0 + metafor 5.2.1, reading only fixtures/ml-global-cases.json):
//   grid_*    an independent R grid (30,001 log-spaced points on [0, range(y)^2]) + optimize() in every local-max bracket;
//   metafor_* rma(method = "ML") from 18 starting values (default + 17 tau2.init), highest log-likelihood kept.
// This file also computes its own independent JS grid (no code shared with re-options.js).
//   node --test multiplicative-ma/tests/ml-global.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "..", "..");
const core = require(path.join(ROOT, "shared", "ma-core.js"));
globalThis.AlmMaCore = core;
const RE = require(path.join(ROOT, "multiplicative-ma", "re-options.js"));
const CASES = require("./fixtures/ml-global-cases.json").cases;
const REF = require("./fixtures/ml-global-ref.json").fits;

// ML profile log-likelihood up to a constant (same constant as the R reference's pll()).
function pll(y, v, t) {
  let sw = 0, swy = 0, sl = 0;
  for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t); sw += w; swy += w * y[i]; sl += Math.log(v[i] + t); }
  const mu = swy / sw; let r = 0;
  for (let i = 0; i < y.length; i++) r += (y[i] - mu) * (y[i] - mu) / (v[i] + t);
  return -0.5 * (sl + r);
}
// Independent check: 20,001-point log grid on [0, range^2] + golden-section refinement around every grid local max.
function gridMax(y, v) {
  const up = Math.pow(Math.max(...y) - Math.min(...y), 2), g = [0];
  for (let j = 0; j <= 20000; j++) g.push(up * Math.pow(10, -14 + 14 * j / 20000));
  const L = g.map((t) => pll(y, v, t));
  let bt = 0, bl = L[0];
  for (let j = 0; j < g.length; j++) {
    const isMax = (j === 0 || L[j] >= L[j - 1]) && (j === g.length - 1 || L[j] >= L[j + 1]);
    if (!isMax) continue;
    let a = g[Math.max(0, j - 1)], b = g[Math.min(g.length - 1, j + 1)];
    const R = (Math.sqrt(5) - 1) / 2;
    for (let it = 0; it < 200 && b - a > 1e-16 * Math.max(1, b); it++) {
      const c = b - R * (b - a), d = a + R * (b - a);
      if (pll(y, v, c) >= pll(y, v, d)) b = d; else a = c;
    }
    for (const t of [g[j], (a + b) / 2]) { const l = pll(y, v, t); if (l > bl) { bl = l; bt = t; } }
  }
  return { t: bt, ll: bl };
}
const llTol = (l) => 1e-10 * Math.max(1, Math.abs(l));

test("fixture: 63 cases (32 stored + 29 re-run adversarial, synth_k4, mlrev) with R references", () => {
  assert.strictEqual(CASES.length, 63);
  for (const c of CASES) assert.ok(REF[c.id], "no R reference for " + c.id);
});

test("ML tau2 reaches the global maximum: own JS grid, R grid, multi-start metafor", () => {
  const bad = [];
  for (const c of CASES) {
    const t = RE.tau2ML(c.yi, c.vi), l = pll(c.yi, c.vi, t), gm = gridMax(c.yi, c.vi), r = REF[c.id];
    if (!(t >= 0 && isFinite(t))) { bad.push(c.id + " tau2 " + t); continue; }
    if (l < gm.ll - llTol(gm.ll)) bad.push(c.id + " below JS grid max: ll " + l + " < " + gm.ll + " (grid tau2 " + gm.t + ", page " + t + ")");
    if (l < r.grid_ll - llTol(r.grid_ll)) bad.push(c.id + " below R grid max: ll " + l + " < " + r.grid_ll);
    if (r.metafor_ll != null && l < r.metafor_ll - llTol(r.metafor_ll)) bad.push(c.id + " below metafor multi-start: ll " + l + " < " + r.metafor_ll);
    // location: prereg ML tolerance 1e-6 * max(1, |R|) against the R grid + optimize maximiser
    if (Math.abs(t - r.grid_tau2) > 1e-6 * Math.max(1, Math.abs(r.grid_tau2))) bad.push(c.id + " tau2 " + t + " vs R grid " + r.grid_tau2);
    if (Math.abs(t - r.metafor_tau2) > 1e-6 * Math.max(1, Math.abs(r.metafor_tau2))) bad.push(c.id + " tau2 " + t + " vs metafor multi-start " + r.metafor_tau2);
  }
  assert.deepStrictEqual(bad, []);
});

test("mlrev: the review's worst case (page was tau2 = 0) now gives the interior global maximum", () => {
  const c = CASES.find((x) => x.id === "mlrev"), t = RE.tau2ML(c.yi, c.vi);
  assert.ok(Math.abs(t - REF.mlrev.grid_tau2) <= 1e-6 * Math.max(1, REF.mlrev.grid_tau2), "mlrev tau2 " + t + " vs " + REF.mlrev.grid_tau2);
  assert.ok(t > 3 && t < 4.5, "mlrev tau2 " + t);
  const f = RE.pool(c.yi, c.vi, { method: "ML" });
  assert.strictEqual(f.tau2, t); assert.strictEqual(f.method, "ML");
});

test("where the shared estimator already sits on the global maximum, ML is bit-identical to it", () => {
  const ex = { yi: [0.10, 0.30, 0.50, 0.20, 0.90, 0.40, 1.10, 0.05], sei: [0.20, 0.25, 0.18, 0.30, 0.22, 0.28, 0.35, 0.15] };
  const vi = ex.sei.map((s) => s * s);
  assert.strictEqual(RE.tau2ML(ex.yi, vi), core.tau2ML(ex.yi, vi));
  const c = CASES.find((x) => x.id === "synth_k4");
  assert.strictEqual(RE.tau2ML(c.yi, c.vi), core.tau2ML(c.yi, c.vi), "synth_k4: shared estimator was already at the global max");
});

test("every non-ML estimator and test is exactly the shared pool() result", () => {
  const sets = CASES.slice(0, 6).concat([{ yi: [0.10, 0.30, 0.50, 0.20, 0.90, 0.40, 1.10, 0.05], vi: [0.04, 0.0625, 0.0324, 0.09, 0.0484, 0.0784, 0.1225, 0.0225] }]);
  for (const s of sets) for (const m of RE.METHODS) for (const o of [{}, { knha: true }, { knha: true, knhaFloor: true }]) {
    if (m === "ML") continue;
    const opts = Object.assign({ method: m }, o);
    assert.deepStrictEqual(RE.pool(s.yi, s.vi, opts), core.pool(s.yi, s.vi, opts), m + " " + JSON.stringify(o));
  }
});

test("ML edge inputs: k = 2, equal effects, refusals", () => {
  assert.strictEqual(RE.tau2ML([0.3, 0.3, 0.3], [0.1, 0.2, 0.3]), 0);
  // k = 2 closed form: tau2 = max(0, ((y1-y2)^2 - v1 - v2) / 2) when v1 = v2 (equal-variance ML)
  assert.ok(Math.abs(RE.tau2ML([0, 2], [0.5, 0.5]) - Math.max(0, (4 - 2 * 0.5 * 2) / 4)) < 1e-12);
  assert.throws(() => RE.tau2ML([0.1, NaN], [0.1, 0.1]), RangeError);
  assert.throws(() => RE.tau2ML([0.1, 0.2], [0.1, 0]), RangeError);
});

// Fix cycle 1 (Chrome capture): on five real large-k metadat sets the first build refused ("did not resolve"): near the
// maximum the interval bound could never fall below best + 1e-11 because the rounding slack of ll (~1e-10 at k = 66)
// exceeded it, so every interval was split down to adjacent doubles. Requirement: these resolve, quickly, at the
// global maximum, matching metafor.
test("large k (66 to 1653 studies, metadat): ML resolves at the global maximum and matches metafor", () => {
  const L = require("./fixtures/ml-largek-cases.json").cases, bad = [];
  for (const c of L) {
    const t0 = Date.now(); let t;
    try { t = RE.tau2ML(c.yi, c.vi); } catch (e) { bad.push(c.id + " refused: " + e.message); continue; }
    const ms = Date.now() - t0, gm = gridMax(c.yi, c.vi), l = pll(c.yi, c.vi, t);
    if (ms > 3000) bad.push(c.id + " took " + ms + " ms");
    if (l < gm.ll - llTol(gm.ll)) bad.push(c.id + " below JS grid max");
    if (Math.abs(t - c.metafor_ml_tau2) > 1e-6 * Math.max(1, c.metafor_ml_tau2)) bad.push(c.id + " tau2 " + t + " vs metafor " + c.metafor_ml_tau2);
  }
  assert.deepStrictEqual(bad, []);
});
