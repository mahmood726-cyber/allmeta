// Latent class meta-analysis of two tests without a gold standard (dta-glmm/latent.js) against the R package
// CopulaREMADA 1.8.1 (imperfectREMADA.norm / .beta, imperfect.REMADA.loglik.*), Pap data, first 20 / 40 / 59 studies,
// each of the five parameters random, logit-normal and beta. Reference: dta-glmm/validate/latent-class-reference.R
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const L = require(path.join(root, "dta-glmm/latent.js"));
const ref = JSON.parse(readFileSync(path.join(root, "dta-glmm/validate/latent-class-reference.json"), "utf8"));
const sub = (n) => Object.fromEntries(["y11", "y10", "y01", "y00"].map((k) => [k, ref.data[k].slice(0, n)]));

test("negative log-likelihood equals imperfect.REMADA.loglik.norm / .beta at 60 fixed points", () => {
  assert.equal(ref.points.length, 60);
  for (const p of ref.points) {
    const v = L.negLogLik(p.margin, p.sel, p.par, sub(p.n));
    assert.ok(Math.abs(v - p.nll) <= 1e-10 * Math.abs(p.nll), `n=${p.n} ${p.margin} sel=${p.sel}: page ${v}, R ${p.nll}`);
  }
});

test("fits reach at least R's log-likelihood; estimates and SEs agree where R's optimum is the optimum and the model is identified", () => {
  assert.equal(ref.fits.length, 18);
  let same = 0, better = 0;
  for (const f of ref.fits) {
    const fit = L.fit(sub(f.n), f.margin, f.sel, { mode: "r" }), tag = `n=${f.n} ${f.margin} sel=${f.sel}`;
    const d = fit.logLik - f.logLik;
    assert.ok(d >= -1e-6, `${tag}: page ${fit.logLik}, R ${f.logLik}`);
    if (d > 1e-3) { better++; continue; }
    same++;
    fit.estimates.forEach((v, i) => assert.ok(Math.abs(v - f.est[i]) <= 2e-3, `${tag} estimate ${i}: page ${v}, R ${f.est[i]}`));
    if (fit.se) fit.se.forEach((v, i) => { if (v != null && f.se[i] != null) assert.ok(Math.abs(v - f.se[i]) <= 5e-3 * f.se[i], `${tag} SE ${i}: page ${v}, R ${f.se[i]}`); });
  }
  assert.ok(same >= 12 && better >= 5, `same ${same}, better ${better}`);
});

test("where R's fit stopped short, R's own likelihood at the page's parameters equals the page's and beats R's fit", () => {
  assert.equal(ref.rFitStopped.length, 5);
  for (const o of ref.rFitStopped) {
    const v = L.negLogLik(o.margin, o.sel, o.par, sub(o.n));
    assert.ok(Math.abs(v - o.rNllAtPar) <= 1e-9 * o.rNllAtPar, `n=${o.n} ${o.margin} sel=${o.sel}: page ${v}, R ${o.rNllAtPar}`);
    assert.ok(o.rNllAtPar < o.rFitNll - 1e-3, `${o.rNllAtPar} vs R fit ${o.rFitNll}`);
  }
});

test("R's imperfectREMADA fails with an error on the 12 fits where its Hessian is singular; the page returns the fit and says so", () => {
  assert.equal(ref.rErrors.length, 12);
  for (const e of ref.rErrors) {
    const fit = L.fit(sub(e.n), e.margin, e.sel, { mode: "r" });
    assert.ok(Number.isFinite(fit.logLik));
    assert.ok(fit.boundary ? fit.se === null : fit.se.every((x) => x === null || Number.isFinite(x)), `n=${e.n} ${e.margin} sel=${e.sel}`);
  }
});

test("log-sum-exp likelihood keeps every study; R's package drops five large studies whose probability underflows to 0", () => {
  const c = ref.stableCheck, d = sub(c.n);
  const stable = L.negLogLik(c.margin, c.sel, c.par, d, "stable", null, 30), asR = L.negLogLik(c.margin, c.sel, c.par, d, "r", {});
  assert.ok(Math.abs(-stable - c.rLogSumExp) <= 1e-9 * Math.abs(c.rLogSumExp), `stable ${-stable}, R log-sum-exp ${c.rLogSumExp}`);
  assert.ok(Math.abs(-asR - c.rPackageLogLik) <= 1e-9 * Math.abs(c.rPackageLogLik), `R mode ${-asR}, R package ${c.rPackageLogLik}`);
  const info = {}; L.negLogLik(c.margin, c.sel, c.par, d, "r", info);
  assert.deepEqual(info.dropped.map((i) => i + 1), c.droppedStudies);
  assert.deepEqual(info.dropped.map((i) => d.y11[i] + d.y10[i] + d.y01[i] + d.y00[i]), c.droppedSizes);
  const fit = L.fit(d, "norm", 1);                       // default: all studies
  assert.equal(fit.mode, "stable"); assert.ok(fit.rDropped.length >= 1);
  assert.ok(fit.logLik < -15000);                        // the five large studies contribute about -11000
});

test("all-studies mode uses 200 nodes: matches exact integration (4001 nodes) where 30 nodes are far off", () => {
  // exact optimum (4001-point rule, pc2 and this run): prevalence 0.589 (SE 0.062), SD of logit prevalence 1.863 (SE 0.206), logLik -20939.4308
  const d = sub(59), fit = L.fit(d, "norm", 1);
  assert.ok(Math.abs(fit.logLik + 20939.4308) <= 1e-3, `logLik ${fit.logLik}`);
  assert.ok(Math.abs(fit.estimates[0] - 0.589) <= 2e-3 && Math.abs(fit.se[0] - 0.062) <= 2e-3, `prevalence ${fit.estimates[0]} (${fit.se[0]})`);
  assert.ok(Math.abs(fit.estimates[5] - 1.863) <= 3e-3 && Math.abs(fit.se[5] - 0.206) <= 3e-3, `SD ${fit.estimates[5]} (${fit.se[5]})`);
  const exact = -L.negLogLik("norm", 1, fit.par, d, "stable", null, 4001), n200 = -L.negLogLik("norm", 1, fit.par, d, "stable", null, 200), n30 = -L.negLogLik("norm", 1, fit.par, d, "stable", null, 30);
  assert.ok(Math.abs(exact - n200) < 1e-3, `200 nodes ${n200}, exact ${exact}`);
  assert.ok(Math.abs(exact - n30) > 0.3, `30 nodes would be ${n30}`);
  assert.ok(Math.abs(L.fit(sub(40), "norm", 1).estimates[0] - 0.599) <= 2e-3);   // 30 nodes give 0.524
});

test("an optimum on the Se2 + Sp2 = 1 limit gets no standard errors", () => {
  for (const [n, sel] of [[20, 3], [40, 5]]) {
    const fit = L.fit(sub(n), "norm", sel, { mode: "r" });
    assert.equal(fit.boundary, true, `n=${n} sel=${sel}`); assert.equal(fit.se, null);
  }
});

test("inputs that cannot be fitted are refused", () => {
  const d = sub(20);
  assert.throws(() => L.fit(d, "gamma", 1), /margin must be/);
  assert.throws(() => L.fit(d, "norm", 6), /select.random/);
  assert.throws(() => L.fit({ y11: [1, 2], y10: [1, 1], y01: [1, 1], y00: [1, 1] }, "norm", 1), /At least 3 studies/);
  assert.throws(() => L.fit({ y11: [0, 0, 0], y10: [0, 0, 0], y01: [0, 0, 0], y00: [0, 0, 0] }, "norm", 1), /no subjects/);
  assert.throws(() => L.fit({ y11: [3, 2, 0, 4], y10: [1, 1, 0, 2], y01: [1, 1, 0, 2], y00: [5, 6, 0, 7] }, "norm", 1), /Study 3 has no subjects/);
  assert.throws(() => L.fit({ y11: [1, 2, -3], y10: [1, 1, 1], y01: [1, 1, 1], y00: [1, 1, 1] }, "norm", 1), /whole number/);
});
