// Bivariate binomial-normal model for diagnostic accuracy (shared/dta-glmm.js) against saved R output:
// lme4::glmer (Laplace), the optimum of lme4's objective with its inner tolerance tightened, and the
// same marginal likelihood written out independently in plain R for 1, 5 and 9 quadrature points.
// Reference: dta-glmm/validate/dta-glmm-reference.R -> dta-glmm-reference.json
// Parameter order in R: (l11, l21, l22, muA, muB), Sigma = L L'.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/dta-glmm.js"));
const ref = JSON.parse(readFileSync(path.join(root, "dta-glmm/validate/dta-glmm-reference.json"), "utf8"));

const studies = (id) => { const d = ref.sets[id]; return d.TP.map((tp, i) => ({ tp, fn: d.FN[i], fp: d.FP[i], tn: d.TN[i] })); };
const asPar = (v) => ({ l11: v[0], l21: v[1], l22: v[2], muA: v[3], muB: v[4] });
// Sigma from a Cholesky vector, so that sign conventions of L do not matter
const sigma = (v) => ({ a: v[0] * v[0], b: v[1] * v[1] + v[2] * v[2], c: v[0] * v[1] });
function close(a, b, tol, what) {
  const d = Math.abs(a - b);
  assert.ok(d <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a}, R ${b}, difference ${d.toExponential(2)} > ${tol}`);
}
const fits = ref.cases.map((c) => ({ c, f: G.fit(studies(c.id), { nAGQ: 1 }) }));

test("reference: glmer of lme4 2.0 on 7 data sets, with zero cells and one-row studies among them", () => {
  assert.equal(ref.cases.length, 7);
  assert.ok(ref.versions.lme4.startsWith("2.0"));
  assert.ok(ref.sets.sparse.FN.includes(0) && ref.sets.sparse.FP.includes(0));
  assert.ok(ref.cases.find((c) => c.id === "kearon1998").glmer.oneRowStudies > 0);
});

test("the likelihood itself: equal to the independent R code at the same parameters, for 1, 5 and 9 points", () => {
  for (const c of ref.cases) {
    const s = studies(c.id), at = asPar(c.independent.at);
    close(G.logLikAt(s, at, 1), c.independent.logLik1, 1e-11, c.id + " nAGQ 1");
    close(G.logLikAt(s, at, 5), c.independent.logLik5, 1e-11, c.id + " nAGQ 5");
    close(G.logLikAt(s, at, 9), c.independent.logLik9, 1e-11, c.id + " nAGQ 9");
    close(G.logLikAt(s, asPar(c.independent.atGlmer), 1), c.independent.logLik1AtGlmer, 1e-11, c.id + " at glmer's estimate");
  }
});

test("Laplace: -2 logLik at glmer's estimate equals glmer's deviance (lme4's inner-loop noise allowed)", () => {
  for (const c of ref.cases) close(-2 * G.logLikAt(studies(c.id), asPar(c.independent.atGlmer), 1), c.glmer.deviance, 1e-5, c.id);
});

test("every Laplace fit converges, and is at least as high as glmer and as the refined lme4 optimum", () => {
  for (const { c, f } of fits) {
    assert.equal(f.converged, true, c.id);
    assert.ok(f.logLik >= c.glmer.logLik - 1e-6, `${c.id}: page ${f.logLik}, glmer ${c.glmer.logLik}`);
    assert.ok(f.logLik >= c.independent.logLik1 - 1e-9, `${c.id}: page ${f.logLik}, refined ${c.independent.logLik1}`);
  }
});

test("Laplace optimum equals the independent R Newton optimum: estimates, covariance matrix, standard errors", () => {
  let n = 0;
  for (const { c, f } of fits) {
    const o = c.independent.optimum1; if (!o) continue;
    if (Math.max(...o.gradient.map(Math.abs)) > 1e-5) continue;       // only where R's own Newton iteration converged
    const sg = sigma(o.par);
    close(f.logitSens.estimate, o.par[3], 1e-6, c.id + " muA"); close(f.logitSpec.estimate, o.par[4], 1e-6, c.id + " muB");
    close(f.between.varSens, sg.a, 1e-5, c.id + " var sens"); close(f.between.varSpec, sg.b, 1e-5, c.id + " var spec"); close(f.between.cov, sg.c, 1e-5, c.id + " cov");
    close(f.logLik, o.logLik, 1e-9, c.id + " logLik");
    if (!f.between.onBoundary) {
      close(f.logitSens.se, Math.sqrt(o.cov[3 * 5 + 3]), 1e-4, c.id + " se muA"); close(f.logitSpec.se, Math.sqrt(o.cov[4 * 5 + 4]), 1e-4, c.id + " se muB");
      close(f.covFixed, o.cov[3 * 5 + 4], 1e-4, c.id + " cov(muA, muB)");
    }
    n++;
  }
  assert.ok(n >= 4, "sets compared: " + n);
});

test("against glmer as printed: summary sensitivity and specificity, standard errors, variance components", () => {
  for (const { c, f } of fits) {
    const g = c.glmer;
    close(f.logitSens.estimate, g.fixef[0], 5e-3, c.id + " muA"); close(f.logitSpec.estimate, g.fixef[1], 5e-3, c.id + " muB");
    close(f.sens.estimate, 1 / (1 + Math.exp(-g.fixef[0])), 1e-3, c.id + " sens"); close(f.spec.estimate, 1 / (1 + Math.exp(-g.fixef[1])), 1e-3, c.id + " spec");
    if (!f.between.onBoundary && c.id !== "IAQ") {     // IAQ: glmer's standard errors are wrong, see the next test
      close(f.logitSens.se, g.se[0], 2e-2, c.id + " se muA"); close(f.logitSpec.se, g.se[1], 2e-2, c.id + " se muB");
      close(f.between.varSens, g.varSens, 2e-2, c.id + " var sens"); close(f.between.varSpec, g.varSpec, 2e-2, c.id + " var spec");
      close(f.between.corr, g.corr, 2e-2, c.id + " corr");
    }
    close(f.AIC, g.AIC, 1e-5, c.id + " AIC"); close(f.BIC, g.BIC, 1e-5, c.id + " BIC");
  }
});

test("IAQ data: glmer warns of non-convergence and its standard errors are 100 times too small; the page agrees with the independent R code", () => {
  const { c, f } = fits.find((x) => x.c.id === "IAQ"), o = c.independent.optimum1;
  assert.ok(c.glmer.warnings.some((w) => /failed to converge/.test(w)), "glmer's warning is saved");
  assert.equal(f.converged, true);
  assert.ok(c.glmer.se[0] < 0.01 && c.glmer.se[1] < 0.01, "glmer SEs as saved: " + c.glmer.se.join(", "));
  close(f.logitSens.se, Math.sqrt(o.cov[18]), 1e-5, "se muA against independent R");
  close(f.logitSpec.se, Math.sqrt(o.cov[24]), 1e-5, "se muB against independent R");
  assert.ok(f.logitSens.se > 0.25 && f.logitSpec.se > 0.3);
  // the point estimates agree, so it is glmer's covariance matrix that fails, not its fit
  close(f.logitSens.estimate, c.glmer.fixef[0], 2e-3, "muA"); close(f.logitSpec.estimate, c.glmer.fixef[1], 2e-3, "muB");
});

test("glmer's messages are saved: silent on five sets, singular fit on the sparse set", () => {
  const w = Object.fromEntries(ref.cases.map((c) => [c.id, c.glmer.warnings]));
  for (const id of ["AuditC", "SAQ", "skin_tests", "Dementia", "kearon1998"]) assert.deepEqual(w[id], [], id);
  assert.ok(w.sparse.some((m) => /singular/.test(m)));
  assert.equal(fits.find((x) => x.c.id === "sparse").f.between.onBoundary, true);
});

test("5 x 5 quadrature equals the independent R optimum (glmer cannot fit this)", () => {
  let n = 0;
  for (const c of ref.cases) {
    const o = c.independent.optimum5; if (!o || Math.max(...o.gradient.map(Math.abs)) > 1e-5) continue;
    const f = G.fit(studies(c.id), { nAGQ: 5 }), sg = sigma(o.par);
    assert.equal(f.converged, true);
    close(f.logitSens.estimate, o.par[3], 1e-6, c.id + " muA"); close(f.logitSpec.estimate, o.par[4], 1e-6, c.id + " muB");
    close(f.between.varSens, sg.a, 1e-5, c.id + " var sens"); close(f.between.varSpec, sg.b, 1e-5, c.id + " var spec");
    close(f.logLik, o.logLik, 1e-9, c.id + " logLik");
    n++;
  }
  assert.ok(n >= 1, "sets compared: " + n);
});

test("quadrature settles: 9 and 15 points give the same answer", () => {
  for (const id of ["AuditC", "sparse", "skin_tests"]) {
    const a = G.fit(studies(id), { nAGQ: 9 }), b = G.fit(studies(id), { nAGQ: 15 });
    assert.equal(a.converged && b.converged, true, id);
    close(a.logitSens.estimate, b.logitSens.estimate, 1e-5, id + " muA"); close(a.logitSpec.estimate, b.logitSpec.estimate, 1e-5, id + " muB");
    close(a.logLik, b.logLik, 1e-5, id + " logLik");
  }
});

test("derived summaries and regions are consistent with the estimates", () => {
  const f = fits.find((x) => x.c.id === "AuditC").f, se = f.sens.estimate, sp = f.spec.estimate;
  close(f.dor.estimate, (se / (1 - se)) * (sp / (1 - sp)), 1e-12, "DOR");
  close(f.lrPos.estimate, se / (1 - sp), 1e-12, "LR+"); close(f.lrNeg.estimate, (1 - se) / sp, 1e-12, "LR-");
  close(f.dor.logSe, Math.sqrt(f.logitSens.se ** 2 + f.logitSpec.se ** 2 + 2 * f.covFixed), 1e-12, "se log DOR");
  // the summary ROC curve passes through the summary point
  const ratio = f.sroc.slope, lf = Math.log((1 - sp) / sp);
  close(1 / (1 + Math.exp(-(f.logitSens.estimate + ratio * (lf + f.logitSpec.estimate)))), se, 1e-12, "SROC at the summary point");
  // the prediction region is wider than the confidence region
  const width = (r) => Math.max(...r.map((p) => p.sens)) - Math.min(...r.map((p) => p.sens));
  assert.ok(width(f.predictionRegion) > width(f.confidenceRegion));
  const lv = G.fit(studies("AuditC"), { level: 0.9 });
  close(lv.sens.upper - lv.sens.lower < f.sens.upper - f.sens.lower ? 1 : 0, 1, 0, "90% interval is narrower");
});

test("zero cells are used as observed: adding 0.5 would change the result", () => {
  const s = studies("sparse"), f = fits.find((x) => x.c.id === "sparse").f;
  assert.equal(f.k, 9);
  const g = G.fit(s.map((d) => ({ tp: d.tp * 2 + 1, fn: d.fn * 2 + 1, fp: d.fp * 2 + 1, tn: d.tn * 2 + 1 })), {});
  assert.ok(Math.abs(g.logitSens.estimate - f.logitSens.estimate) > 0.05);
});

test("bad input is refused, not repaired", () => {
  assert.throws(() => G.fit([]), /No studies/);
  assert.throws(() => G.fit([{ tp: 1, fn: 1, fp: 1, tn: 1 }]), /At least two/);
  assert.throws(() => G.fit([{ tp: 1.5, fn: 1, fp: 1, tn: 1 }, { tp: 5, fn: 1, fp: 1, tn: 9 }]), /TP must be a whole number/);
  assert.throws(() => G.fit([{ tp: 0, fn: 0, fp: 0, tn: 0 }, { tp: 5, fn: 1, fp: 1, tn: 9 }]), /all four cells are 0/);
  assert.throws(() => G.fit(studies("AuditC"), { nAGQ: 2.5 }), /quadrature/);
});
