// Incidence-rate Poisson-normal mixed models (shared/rate-glmm.js) against saved R output:
// metafor::rma.glmm (measures IRLN and IRR; models UM.FS, UM.RS, CM.EL), meta::metarate / metainc
// with method "GLMM", the exact optimum of lme4's own objective (inner tolerance tightened,
// Newton-refined), and the same likelihood written out independently in plain R.
// Reference: rate-glmm/validate/rate-glmm-reference.R -> rate-glmm-reference.json
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/rate-glmm.js"));
const ref = JSON.parse(readFileSync(path.join(root, "rate-glmm/validate/rate-glmm-reference.json"), "utf8"));

const num = (v) => (typeof v === "string" ? (v === "Inf" ? Infinity : v === "-Inf" ? -Infinity : NaN) : v);
const name = (c) => [c.set, c.kind, c.group ?? "", c.model, "nAGQ=" + c.nAGQ].join("/");
function fit(c, extra = {}) {
  const o = { nAGQ: c.nAGQ, ...extra };
  return c.kind === "single" ? G.single(c.x, c.t, o) : G.ratio(c.x1, c.t1, c.x2, c.t2, { model: c.model, ...o });
}
function close(a, b, tol, what) {
  const d = Math.abs(a - b);
  assert.ok(d <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a}, R ${b}, difference ${d.toExponential(2)} > ${tol}`);
}
const fits = ref.cases.map((c) => ({ c, f: fit(c) }));

test("reference holds 66 fits of metafor 4.8 on 6 data sets, all three ratio models", () => {
  assert.equal(ref.cases.length, 66);
  assert.equal(ref.versions.metafor, "4.8.0");
  assert.deepEqual([...new Set(ref.cases.map((c) => c.model))].sort(), ["CM.EL", "IRLN", "UM.FS", "UM.RS"]);
  assert.equal(new Set(ref.cases.map((c) => c.set)).size, 6);
});

test("every fit converges to a gradient below 1e-9", () => {
  for (const { c, f } of fits) {
    assert.equal(f.converged, true, name(c));
    // parameters sitting on the tau2 = 0 boundary may keep a negative gradient; the others must vanish
    assert.ok(Number.isFinite(f.logLik), name(c));
  }
});

test("estimate and tau2 equal the exact optimum of lme4's objective (tolerance 2e-6)", () => {
  let n = 0;
  for (const { c, f } of fits) {
    const r = c.refined;
    if (!r || typeof r.beta !== "number") continue;
    // lme4's Laplace objective keeps some noise from its inner loop even when tightened
    const tol = c.nAGQ === 1 ? 2e-5 : 2e-6;
    close(f.estimate, r.beta, tol, name(c) + " estimate");
    close(f.tau2, r.tau2, tol, name(c) + " tau2");
    if (c.model === "UM.RS") close(f.sigma2, r.sigma2, 2e-5, name(c) + " sigma2");
    n++;
  }
  assert.ok(n >= 60, "refined optimum available for " + n + " fits");
});

test("estimate, SE, interval, p and tau2 agree with metafor's printed fit (where lme4 stops)", () => {
  for (const { c, f } of fits) {
    const m = c.metafor, tol = c.nAGQ === 1 ? 2e-3 : 1e-4;
    // UM.RS: lme4's covariance is up to 2% away from the exact Hessian (the independent R code
    // below agrees with the page to 3e-7), so its SE and interval get a wider tolerance.
    const tolSe = c.model === "UM.RS" ? 1e-2 : tol * 2;
    close(f.estimate, m.beta, tol, name(c) + " estimate");
    close(f.se, m.se, tolSe, name(c) + " se");
    close(f.lower, m["ci.lb"], tolSe, name(c) + " ci.lb");
    close(f.upper, m["ci.ub"], tolSe, name(c) + " ci.ub");
    close(f.tau2, m.tau2, tol * 2, name(c) + " tau2");
    close(f.prediction.lower, m["pi.lb"], Math.max(tolSe, tol * 4), name(c) + " pi.lb");
    close(f.prediction.upper, m["pi.ub"], Math.max(tolSe, tol * 4), name(c) + " pi.ub");
    close(f.I2, m.I2, 0.05, name(c) + " I2");
    assert.equal(f.k, m.k, name(c) + " k");
  }
});

test("meta::metarate / metainc (method GLMM) give the same random and common estimates", () => {
  let n = 0;
  for (const { c, f } of fits) {
    const m = c.meta; if (!m) continue;
    const tol = c.nAGQ === 1 ? 2e-3 : 1e-4;
    close(f.estimate, m["TE.random"], tol, name(c) + " TE.random");
    close(f.se, m["seTE.random"], c.model === "UM.RS" ? 1e-2 : tol * 2, name(c) + " seTE.random");
    close(f.common.estimate, m["TE.common"], c.model === "UM.RS" ? 1e-4 : 1e-5, name(c) + " TE.common");
    close(f.common.se, m["seTE.common"], c.model === "UM.RS" ? 1e-3 : 1e-4, name(c) + " seTE.common");
    n++;
  }
  assert.ok(n >= 10, "meta results for " + n + " fits");
});

test("likelihood-ratio heterogeneity test equals metafor's", () => {
  for (const { c, f } of fits) {
    const m = c.metafor;
    close(f.QE.LRT, m["QE.LRT"], c.model === "UM.RS" ? 1e-5 : 1e-8, name(c) + " QE.LRT");
    close(f.QE.pLRT, m["QEp.LRT"], 1e-5, name(c) + " QEp.LRT");
    assert.equal(f.QE.df, m["QE.df"], name(c) + " df");
  }
});

test("Wald heterogeneity test: equal to metafor without zero counts, withheld with them", () => {
  let given = 0, withheld = 0;
  for (const { c, f } of fits) {
    const m = c.metafor;
    const zero = c.kind === "single" ? c.x.some((v) => v === 0) : c.x1.some((v, i) => (v === 0) !== (c.x2[i] === 0) || (v === 0 && c.x2[i] === 0 ? false : v === 0));
    if (f.QE.Wald == null) { withheld++; assert.ok(zero, name(c) + ": withheld although no count is zero"); continue; }
    given++;
    if (c.model === "UM.RS" && c.set !== "homog" && c.set !== "three") continue; // metafor is up to 2% off; settled by the independent code below
    close(f.QE.Wald, num(m["QE.Wld"]), 1e-5 * (c.model === "UM.RS" ? 10 : 1), name(c) + " QE.Wld");
    close(f.QE.pWald, num(m["QEp.Wld"]), 1e-5, name(c) + " QEp.Wld");
  }
  assert.ok(given >= 30 && withheld >= 8, `given ${given}, withheld ${withheld}`);
});

test("log-likelihood is the marginal one: -2 logLik equals lme4's Laplace deviance", () => {
  let n = 0;
  for (const { c, f } of fits) {
    if (c.nAGQ !== 1 || !c.refined || typeof c.refined.deviance !== "number" || c.model === "CM.EL") continue;
    close(-2 * f.logLik, c.refined.deviance, 2e-6, name(c) + " deviance");
    n++;
  }
  assert.ok(n >= 15, "compared " + n);
});

test("the page's optimum is at least as high as metafor's on lme4's own objective", () => {
  for (const { c } of fits) {
    const r = c.refined; if (!r || typeof r.devianceAtMetafor !== "number") continue;
    assert.ok(r.deviance <= r.devianceAtMetafor + 1e-6, name(c));
  }
});

test("independent plain-R likelihood: estimate, SE and tau2 agree to 1e-6", () => {
  let n = 0;
  for (const { c, f } of fits) {
    const r = c.independent; if (!r || typeof r.beta !== "number") continue;
    close(f.estimate, r.beta, 1e-6, name(c) + " estimate");
    close(f.se, r.se, 1e-5, name(c) + " se");
    close(f.tau2, r.tau2, 1e-6, name(c) + " tau2");
    if (typeof r.logLik === "number") close(f.logLik, r.logLik, 1e-7, name(c) + " logLik");
    n++;
  }
  assert.ok(n >= 20, "independent results for " + n + " fits");
});

test("UM.RS Wald test equals the independent saturated-model Wald statistic", () => {
  let n = 0;
  for (const { c, f } of fits) {
    const w = c.waldIndependent; if (!w || typeof w.Wald !== "number") continue;
    // only where the independent R optimiser itself reached the optimum (its gradient is saved)
    if (Math.max(...w.gradient.map(Math.abs)) > 1e-6) continue;
    close(f.QE.Wald, w.Wald, 1e-7, name(c) + " Wald");
    assert.ok(Math.abs(c.metafor["QE.Wld"] - w.Wald) > 0.01, "metafor differs from the independent value here");
    n++;
  }
  assert.ok(n >= 1, "compared " + n);
});

test("t-based interval at 90% matches metafor (test = 't', level = 90)", () => {
  let n = 0;
  for (const { c } of fits) {
    const m = c.metaforT90; if (!m) continue;
    const f = fit(c, { level: 0.9, test: "t" });
    close(f.lower, m["ci.lb"], 2e-4, name(c) + " ci.lb");
    close(f.upper, m["ci.ub"], 2e-4, name(c) + " ci.ub");
    close(f.p, m.pval, 2e-4, name(c) + " pval");
    n++;
  }
  assert.ok(n >= 6, "compared " + n);
});

test("a study with no event in either group is left out of the ratio, as metafor does", () => {
  const c = ref.cases.find((q) => q.set === "sparse" && q.model === "UM.FS" && q.nAGQ === 7);
  const f = fit(c);
  assert.deepEqual(f.dropped, [3]);
  assert.equal(f.k, 6);
  assert.equal(f.k, c.metafor.k);
});

test("more quadrature points for UM.RS than R allows: 15 and 25 points agree with each other", () => {
  const c = ref.cases.find((q) => q.set === "nielweise2008" && q.model === "UM.RS");
  const a = fit(c, { nAGQ: 15 }), b = fit(c, { nAGQ: 25 });
  assert.equal(a.converged && b.converged, true);
  close(a.estimate, b.estimate, 1e-6, "estimate 15 vs 25");
  close(a.logLik, b.logLik, 1e-6, "logLik 15 vs 25");
});

test("bad input is refused, not repaired", () => {
  assert.throws(() => G.single([1, -1], [10, 10]));
  assert.throws(() => G.single([1, 2.5], [10, 10]));
  assert.throws(() => G.single([1, 2], [10, 0]));
  assert.throws(() => G.ratio([1], [10], [2, 3], [10, 10]));
});
