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
    const fit = L.fit(sub(f.n), f.margin, f.sel), tag = `n=${f.n} ${f.margin} sel=${f.sel}`;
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
    const fit = L.fit(sub(e.n), e.margin, e.sel);
    assert.ok(Number.isFinite(fit.logLik));
    assert.ok(fit.boundary ? fit.se === null : fit.se.every((x) => x === null || Number.isFinite(x)), `n=${e.n} ${e.margin} sel=${e.sel}`);
  }
});

test("inputs that cannot be fitted are refused", () => {
  const d = sub(20);
  assert.throws(() => L.fit(d, "gamma", 1), /margin must be/);
  assert.throws(() => L.fit(d, "norm", 6), /select.random/);
  assert.throws(() => L.fit({ y11: [1, 2], y10: [1, 1], y01: [1, 1], y00: [1, 1] }, "norm", 1), /At least 3 studies/);
  assert.throws(() => L.fit({ y11: [1, 2, -3], y10: [1, 1, 1], y01: [1, 1, 1], y00: [1, 1, 1] }, "norm", 1), /whole number/);
});
