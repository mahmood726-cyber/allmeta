// B11 "Will the next trial change this meta-analysis?" — shared/living-forecast.js.
//   node --test tests/b11_living_forecast.test.cjs
// Model (tau2 known, flat prior on mu):  y_new - mu_hat ~ N(0, se^2 + tau2 + v_new);
// updated pool (tau2 fixed) mu' = (W mu + w y)/(W + w), se'^2 = 1/(W + w), W = 1/se^2, w = 1/(v_new + tau2).
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const core = require("../shared/ma-core.js");
const SM = require("../shared/sequential-ma.js");
const LF = require("../shared/living-forecast.js");
const LRP = require("../shared/living-rob-pool.js");
const MC = require("../validation/b11-update-forecast/mc.cjs");
const Z = core._qnorm(0.975);
const pnorm = SM._pnorm;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " got " + a + " want " + b + " (tol " + tol + ")");

const YI = [0.31, 0.12, 0.45, 0.20, 0.05, 0.38], VI = [0.04, 0.06, 0.09, 0.03, 0.05, 0.08];

// Second way: no closed form. The probability is the integral of the predictive density over the set of new
// effects y for which a REAL re-pool (AlmMaCore.pool on k+1 studies, tau2 fixed) is significant.
function numericProb(yi, vi, tau2, vNew, nullValue) {
  const f = core.pool(yi, vi, { method: "DL", tau2: tau2 });
  const sd = Math.sqrt(f.se * f.se + tau2 + vNew);
  const sig = (y) => {
    const u = core.pool(yi.concat([y]), vi.concat([vNew]), { method: "DL", tau2: tau2 });
    return Math.abs(u.mu - nullValue) / u.se >= Z ? 1 : 0;
  };
  const lo = f.mu - 12 * sd, hi = f.mu + 12 * sd, N = 240000, h = (hi - lo) / N;  // midpoint rule, indicator evaluated by pooling
  let s = 0;
  for (let i = 0; i < N; i++) { const y = lo + (i + 0.5) * h; if (sig(y)) s += Math.exp(-0.5 * ((y - f.mu) / sd) ** 2); }
  return { p: s * h / (sd * Math.sqrt(2 * Math.PI)), fit: f };
}

test("tau2 = 0: closed-form P(updated pool significant) equals numerical integration of the real re-pool", () => {
  for (const vNew of [0.01, 0.04, 0.2]) {
    const num = numericProb(YI, VI, 0, vNew, 0);
    const r = LF.forecast({ mu: num.fit.mu, se: num.fit.se, tau2: 0, k: YI.length }, { v: vNew }, { type: "significance" });
    near(r.p_event, num.p, 2e-4, "vNew=" + vNew);
  }
});

test("tau2 > 0 (fixed): closed form equals numerical integration too", () => {
  for (const [tau2, vNew] of [[0.03, 0.04], [0.1, 0.01]]) {
    const num = numericProb(YI, VI, tau2, vNew, 0);
    const r = LF.forecast({ mu: num.fit.mu, se: num.fit.se, tau2, k: YI.length }, { v: vNew }, { type: "significance" });
    near(r.p_event, num.p, 2e-4, "tau2=" + tau2);
  }
});

test("update identity: (W mu + w y)/(W + w) equals AlmMaCore.pool with tau2 fixed on k+1 studies", () => {
  const f = core.pool(YI, VI, { method: "REML" }), vNew = 0.05, y = -0.2;
  const u = LF.updatedPool({ mu: f.mu, se: f.se, tau2: f.tau2 }, y, vNew);
  const p = core.pool(YI.concat([y]), VI.concat([vNew]), { method: "REML", tau2: f.tau2 });
  near(u.mu, p.mu, 1e-12); near(u.se, p.se, 1e-12);
});

test("null value and alpha are honoured; probabilities of the two tails add", () => {
  const fit = { mu: 0.2, se: 0.08, tau2: 0.02, k: 8 };
  const r = LF.forecast(fit, { v: 0.03 }, { type: "significance", nullValue: 0.1, alpha: 0.1 });
  near(r.p_event, r.p_above + r.p_below, 1e-14);
  const zc = core._qnorm(0.95);
  const yb = LF.forecast(fit, { v: 0.03 }, { type: "significance", nullValue: 0.1, alpha: 0.1 });
  assert.ok(Math.abs(yb.crit - zc) < 1e-9);
  // direct check of the upper boundary: at y = y_above the updated z equals crit
  const u = LF.updatedPool(fit, yb.y_above, 0.03);
  near((u.mu - 0.1) / u.se, zc, 1e-9);
  const l = LF.updatedPool(fit, yb.y_below, 0.03);
  near((l.mu - 0.1) / l.se, -zc, 1e-9);
});

test("threshold mode: P(updated estimate below T) against numerical integration; flip y puts mu' exactly on T", () => {
  const fit = { mu: 0.30, se: 0.07, tau2: 0.015, k: 9 }, vNew = 0.02, T = 0.25;
  const sd = Math.sqrt(fit.se ** 2 + fit.tau2 + vNew);
  let s = 0; const N = 200000, lo = fit.mu - 12 * sd, hi = fit.mu + 12 * sd, h = (hi - lo) / N;
  for (let i = 0; i < N; i++) { const y = lo + (i + 0.5) * h; if (LF.updatedPool(fit, y, vNew).mu < T) s += Math.exp(-0.5 * ((y - fit.mu) / sd) ** 2); }
  const r = LF.forecast(fit, { v: vNew }, { type: "threshold", threshold: T, side: "below" });
  near(r.p_event, s * h / (sd * Math.sqrt(2 * Math.PI)), 2e-5);
  near(LF.updatedPool(fit, r.y_cross, vNew).mu, T, 1e-12);
  assert.strictEqual(r.current_side, "above");
  near(r.p_flip, r.p_event, 1e-15);
});

test("flip contour: a more precise new trial needs a LESS extreme effect to flip; y_cross puts the update exactly on the boundary", () => {
  const fit = { mu: 0.30, se: 0.07, tau2: 0.015, k: 9 };
  const c = LF.flipContour(fit, [0.3, 0.2, 0.1, 0.05], { type: "threshold", threshold: 0.2 });
  for (let i = 1; i < c.length; i++) assert.ok(Math.abs(c[i].y_cross - fit.mu) < Math.abs(c[i - 1].y_cross - fit.mu), "monotone in precision");
  c.forEach(p => near(LF.updatedPool(fit, p.y_cross, p.se_new * p.se_new).mu, 0.2, 1e-12));
  // significance mode on a currently significant result
  const cs = LF.flipContour(fit, [0.2, 0.1], { type: "significance" });
  cs.forEach(p => { const u = LF.updatedPool(fit, p.y_cross, p.se_new ** 2); near(Math.abs(u.mu) / u.se, Z, 1e-9); assert.strictEqual(p.flips_when, "new effect below y_cross"); });
});

test("trials to flip: minimal m verified by re-pooling m explicit trials (tau2 fixed)", () => {
  const fit = { mu: 0.30, se: 0.07, tau2: 0.015, k: 9 };
  for (const dec of [{ type: "threshold", threshold: 0.2, side: "below" }, { type: "significance" }]) {
    const r = LF.trialsToFlip(fit, { v: 0.02 }, dec, { assumedEffect: 0.0, maxTrials: 500 });
    assert.ok(r.m >= 1 && r.m < 500);
    const state = (m) => { const u = LF.updatedPoolMany(fit, 0.0, 0.02, m); return dec.type === "threshold" ? u.mu < 0.2 : Math.abs(u.mu) / u.se >= Z; };
    const start = dec.type === "threshold" ? false : true;
    assert.strictEqual(state(r.m), !start); assert.strictEqual(state(r.m - 1), start);
  }
  assert.strictEqual(LF.trialsToFlip(fit, { v: 0.02 }, { type: "threshold", threshold: 0.2, side: "below" }, { assumedEffect: 0.35, maxTrials: 50 }).m, null);
});

test("input guards", () => {
  assert.throws(() => LF.forecast({ mu: 0.1, se: 0, tau2: 0 }, { v: 0.1 }, { type: "significance" }), /se/);
  assert.throws(() => LF.forecast({ mu: 0.1, se: 0.1, tau2: -1 }, { v: 0.1 }, { type: "significance" }), /tau2/);
  assert.throws(() => LF.forecast({ mu: 0.1, se: 0.1, tau2: 0 }, { v: -1 }, { type: "significance" }), /new trial/);
  assert.throws(() => LF.forecast({ mu: 0.1, se: 0.1, tau2: 0 }, { v: 0.1 }, { type: "threshold" }), /threshold/);
  assert.throws(() => LF.forecast({ mu: 0.1, se: 0.1, tau2: 0 }, { v: 0.1 }, { type: "significance", alpha: 2 }), /alpha/);
  assert.strictEqual(LF.newTrialVariance({ sizeMultiple: 4 }, [0.04, 0.04, 0.04]), 0.01);
  assert.strictEqual(LF.newTrialVariance({ n: 100, unitVar: 4 }), 0.04);
});

test("living-rob-pool.updateForecast surfaces the module on a snapshot", () => {
  const rows = [
    { yi: -0.3, vi: 0.01, published_date: "2021-01-15", rob_history: [{ date: "2021-01-15", rob: "low" }] },
    { yi: -0.25, vi: 0.014, published_date: "2021-06-01", rob_history: [{ date: "2021-06-01", rob: "low" }] },
    { yi: -0.4, vi: 0.018, published_date: "2022-02-20", rob_history: [{ date: "2022-02-20", rob: "low" }] },
  ];
  const series = LRP.poolOverTime(rows, ["2022-03-01"]);
  const r = LRP.updateForecast(series[0], { sizeMultiple: 1 }, { type: "significance" }, { typicalVi: [0.01, 0.014, 0.018] });
  assert.ok(r.p_event >= 0 && r.p_event <= 1 && r.fit.k === 3 && r.approximation.length > 20);
});

test("seeded Monte Carlo (tau2 known): mean forecast = empirical frequency of 'updated MA significant' under the model the formula assumes", () => {
  // "posterior": new trial drawn from the flat-prior posterior given the simulated data; "flat": mu0 ~ U(-1.5, 1.5).
  // Both are re-pooled with AlmMaCore.pool on k+1 studies, independently of the closed form.
  const cells = [{ k: 5, tau2: 0, mult: 1 }, { k: 8, tau2: 0.03, mult: 4 }, { k: 4, tau2: 0.06, mult: 0.5 }];
  for (const truth of ["posterior", "flat"]) for (const c of cells) {
    const r = MC.runCell(Object.assign({ reps: 6000, seed: 11, estimator: "known", truth }, c));
    assert.ok(Math.abs(r.diff) <= 4.5 * r.mcse, truth + " " + JSON.stringify(c) + " diff " + r.diff + " mcse " + r.mcse);
  }
});

test("seeded Monte Carlo at ONE fixed true effect: the plug-in forecast is not exactly calibrated, and the gap stays modest", () => {
  // Documented limit (RESULTS.md): the forecast is a flat-prior posterior-predictive probability. At one fixed mu0 the
  // frequency differs from it by a few points. This test pins the size of that gap; it does not claim agreement.
  for (const c of [{ k: 5, tau2: 0, mult: 1 }, { k: 8, tau2: 0.03, mult: 4 }, { k: 4, tau2: 0.06, mult: 0.5 }]) {
    const r = MC.runCell(Object.assign({ reps: 4000, seed: 5, estimator: "REML", truth: "fixed" }, c));
    assert.ok(Math.abs(r.diff) < 0.08, JSON.stringify(c) + " diff " + r.diff);
  }
});

test("MC is deterministic for a seed", () => {
  const a = MC.runCell({ k: 5, tau2: 0.02, mult: 1, reps: 500, seed: 3, estimator: "REML" });
  const b = MC.runCell({ k: 5, tau2: 0.02, mult: 1, reps: 500, seed: 3, estimator: "REML" });
  assert.deepStrictEqual(a, b);
});

// ---- page smoke (Chromium via Playwright; skipped, not passed, if no browser is available) ----
async function withPage(width, fn) {
  let chromium;
  try { chromium = require("playwright").chromium; } catch (e) { return "no playwright"; }
  const root = path.resolve(__dirname, "..");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };
  const srv = http.createServer((q, s) => {
    const f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); }
    s.setHeader("content-type", types[path.extname(f)] || "application/octet-stream"); s.end(fs.readFileSync(f));
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  let browser;
  try { browser = await chromium.launch(); } catch (e) { srv.close(); return "no chromium: " + String(e.message).split("\n")[0]; }
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errs = []; page.on("pageerror", e => errs.push(e.message));
    await page.goto("http://127.0.0.1:" + srv.address().port + "/living-rob-pool/index.html");
    await fn(page, errs);
  } finally { await browser.close(); srv.close(); }
  return null;
}

for (const width of [1280, 390]) {
  test("page smoke at " + width + "px: forecast section renders, labelled, no horizontal overflow", async (t) => {
    const skip = await withPage(width, async (page, errs) => {
      await page.waitForSelector("#fc-p-event", { state: "attached" });
      const txt = await page.textContent("#fc-summary");
      assert.match(txt, /\d+(\.\d+)?%/, "summary gives a probability: " + txt);
      assert.ok((await page.locator("#fc-contour tbody tr").count()) >= 3, "contour rows");
      assert.ok((await page.textContent("#fc-trials")).length > 10);
      // every new input has an accessible name
      for (const id of ["fc-mult", "fc-se", "fc-mode", "fc-threshold", "fc-alpha", "fc-assumed"]) {
        const nm = await page.evaluate((i) => { const e = document.getElementById(i); return e && (e.getAttribute("aria-label") || (e.labels && e.labels[0] && e.labels[0].textContent)); }, id);
        assert.ok(nm && nm.trim().length > 3, id + " has an accessible name");
      }
      assert.ok(await page.evaluate(() => !!document.querySelector("#fc-plot[role=img][aria-label]")), "plot has role/aria-label");
      // change threshold mode and recompute
      await page.selectOption("#fc-mode", "threshold");
      await page.click("#btn-run");
      assert.match(await page.textContent("#fc-summary"), /\d+(\.\d+)?%/);
      const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      assert.ok(over.sw <= over.cw, "horizontal overflow: scrollWidth " + over.sw + " > " + over.cw);
      assert.deepStrictEqual(errs, []);
    });
    if (skip) t.skip(skip);
  });
}
