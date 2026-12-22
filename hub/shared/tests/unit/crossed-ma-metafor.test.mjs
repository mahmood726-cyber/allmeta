// Crossed and nested random-intercept models (shared/crossed-ma.js) against saved R output:
// metafor::rma.mv with one to three random terms (three-level, four-level, crossed), REML and ML,
// with and without moderators, and the exact optimum of the same likelihood found independently
// in R with the matrix-form gradient.
// Reference: crossed-ma/validate/crossed-ma-reference.R -> crossed-ma-reference.json
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/crossed-ma.js"));
const ref = JSON.parse(readFileSync(path.join(root, "crossed-ma/validate/crossed-ma-reference.json"), "utf8"));

const input = (c, extra = {}) => {
  const d = ref.sets[c.set];
  return { yi: d.yi, vi: d.vi, columns: d, terms: c.terms, mods: c.mods ? Object.fromEntries(c.mods.map((m) => [m, d[m]])) : null, method: c.method, test: c.test, level: c.level, profile: false, ...extra };
};
function close(a, b, tol, what) {
  const d = Math.abs(a - b);
  assert.ok(d <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a}, R ${b}, difference ${d.toExponential(2)} > ${tol}`);
}
const fits = ref.cases.map((c) => ({ c, f: G.fit(input(c)) }));

test("reference: 35 metafor 4.8 fits on 6 data sets; nested, crossed and three-term models", () => {
  assert.equal(ref.cases.length, 35);
  assert.equal(ref.versions.metafor, "4.8.0");
  assert.equal(new Set(ref.cases.map((c) => c.set)).size, 6);
  assert.ok(ref.cases.some((c) => c.expanded.length === 3) && ref.cases.some((c) => c.mods) && ref.cases.some((c) => c.method === "ML"));
});

test('"a/b" expands to the nested terms a and a/b, in metafor order', () => {
  for (const { c, f } of fits) {
    assert.deepEqual(f.terms.map((t) => t.name), c.expanded, c.id);
    assert.deepEqual(f.terms.map((t) => t.levels), c.metafor.nlvls, c.id + " number of levels");
  }
  assert.deepEqual(G.expandTerms(["a/b/c", "d:e"]).map((t) => t.cols), [["a"], ["a", "b"], ["a", "b", "c"], ["d", "e"]]);
});

test("every fit converges; free components have a vanishing gradient, boundary ones a negative gradient", () => {
  for (const { c, f } of fits) {
    assert.equal(f.converged, true, c.id);
    f.sigma2.forEach((s, j) => {
      if (s > 0) assert.ok(Math.abs(f.gradient[j]) * s < 1e-10, `${c.id} term ${j}: gradient ${f.gradient[j]}`);
      else assert.ok(f.gradient[j] <= 0, `${c.id} term ${j}: on the boundary with gradient ${f.gradient[j]}`);
    });
  }
});

test("variance components, coefficients, standard errors and log-likelihood equal the exact R optimum (1e-10)", () => {
  for (const { c, f } of fits) {
    const e = c.exact;
    f.sigma2.forEach((s, j) => close(s, e.sigma2[j], 1e-10, `${c.id} sigma2[${j}]`));
    f.beta.forEach((b, j) => { close(b, e.beta[j], 1e-10, `${c.id} beta[${j}]`); close(f.se[j], e.se[j], 1e-10, `${c.id} se[${j}]`); });
    close(f.logLik, e.logLik, 1e-11, c.id + " logLik");
  }
});

test("the same against metafor as printed (its optimiser stops within 1e-6)", () => {
  for (const { c, f } of fits) {
    const m = c.metafor;
    f.sigma2.forEach((s, j) => close(s, m.sigma2[j], 1e-6, `${c.id} sigma2[${j}]`));
    f.beta.forEach((b, j) => {
      close(b, m.beta[j], 1e-6, `${c.id} beta[${j}]`); close(f.se[j], m.se[j], 1e-6, `${c.id} se[${j}]`);
      close(f.statistic[j], m.zval[j], 5e-5, `${c.id} zval[${j}]`); close(f.pval[j], m.pval[j], 1e-6, `${c.id} pval[${j}]`);
      close(f.lower[j], m["ci.lb"][j], 2e-6, `${c.id} ci.lb[${j}]`); close(f.upper[j], m["ci.ub"][j], 2e-6, `${c.id} ci.ub[${j}]`);
    });
    close(f.logLik, m.logLik, 1e-7, c.id + " logLik");
    close(f.AIC, m.AIC, 1e-7, c.id + " AIC"); close(f.BIC, m.BIC, 1e-7, c.id + " BIC"); close(f.AICc, m.AICc, 1e-7, c.id + " AICc");
    assert.ok(f.logLik >= m.logLik - 1e-10, c.id + ": the page's optimum is not below metafor's");
  }
});

test("Q test, moderator test, prediction interval and multilevel I2 equal metafor", () => {
  for (const { c, f } of fits) {
    const m = c.metafor;
    close(f.QE.statistic, m.QE, 1e-12, c.id + " QE"); close(f.QE.p, m.QEp, 1e-10, c.id + " QEp"); assert.equal(f.QE.df, m.QEdf);
    if (c.mods) { close(f.QM.statistic, m.QM, 1e-6, c.id + " QM"); close(f.QM.p, m.QMp, 1e-6, c.id + " QMp"); assert.equal(f.prediction, undefined); }
    else { assert.equal(f.QM, null); close(f.prediction.lower, m["pi.lb"], 1e-5, c.id + " pi.lb"); close(f.prediction.upper, m["pi.ub"], 1e-5, c.id + " pi.ub"); }
    f.terms.forEach((t, j) => close(t.I2, m.I2[j], 5e-4, `${c.id} I2[${j}]`));
    close(f.I2total, m.I2total, 5e-4, c.id + " I2 total");
    if (c.test === "t") assert.equal(f.ddf, m.ddf[0], c.id + " ddf");
  }
});

test("metafor's own optimum has a larger gradient than the page's (exact gradient, R)", () => {
  let worse = 0;
  for (const { c, f } of fits) {
    const gR = Math.max(...c.exact.gradientAtMetafor.map((g, j) => (c.exact.sigma2[j] > 0 ? Math.abs(g) : 0)));
    const gP = Math.max(...f.gradient.map((g, j) => (f.sigma2[j] > 0 ? Math.abs(g) : 0)));
    assert.ok(gP < 1e-8, c.id + " page gradient " + gP);
    if (gR > 1e-8) worse++;
  }
  assert.ok(worse >= 25, "metafor stops with a gradient above 1e-8 in " + worse + " of 35 fits");
});

test("log-likelihood and gradient at metafor's estimates equal R's independent matrix-form values", () => {
  for (const { c } of fits) {
    const at = G.logLikAt(input(c), c.metafor.sigma2);
    close(at.logLik, c.exact.logLikAtMetafor, 1e-11, c.id + " logLik");
    at.gradient.forEach((g, j) => close(g, c.exact.gradientAtMetafor[j], 1e-7, `${c.id} gradient[${j}]`));
  }
});

test("profile-likelihood intervals of the variance components: equal to metafor confint within its root tolerance, and exact", () => {
  let n = 0;
  for (const c of ref.cases.filter((q) => q.confint)) {
    const f = G.fit(input(c, { profile: true })), cut = G._dist.qchisq(c.level, 1);
    f.terms.forEach((t, j) => {
      const r = c.confint[j];
      close(t.lower, r.lower, 1e-4, `${c.id} lower[${j}]`); close(t.upper, r.upper, 1e-4, `${c.id} upper[${j}]`);   // uniroot tol in R is 1.2e-4
      if (t.lower > 0) close(f.profileDeviance(j, t.lower), cut, 1e-7, `${c.id} deviance at lower[${j}]`);
      else assert.ok(f.profileDeviance(j, 0) <= cut + 1e-9, `${c.id} lower[${j}] is 0 because 0 is inside the interval`);
      close(f.profileDeviance(j, t.upper), cut, 1e-7, `${c.id} deviance at upper[${j}]`);
      n++;
    });
  }
  assert.ok(n >= 9, "intervals compared: " + n);
});

test("the order of the rows and of the terms does not change the result", () => {
  const c = ref.cases.find((q) => q.id === "crede-nested+year-REML"), d = ref.sets[c.set], f0 = fits.find((x) => x.c === c).f;
  const perm = d.yi.map((_, i) => i).sort((a, b) => ((a * 7919) % 97) - ((b * 7919) % 97));
  const cols = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, perm.map((i) => v[i])]));
  const f = G.fit({ yi: cols.yi, vi: cols.vi, columns: cols, terms: ["year", "studyid/sampleid"], method: "REML", profile: false });
  close(f.beta[0], f0.beta[0], 1e-11, "beta");
  close(f.terms.find((t) => t.name === "year").sigma2, f0.terms.find((t) => t.name === "year").sigma2, 1e-10, "sigma2 year");
  close(f.logLik, f0.logLik, 1e-11, "logLik");
});

test("models that cannot be estimated are refused with the reason", () => {
  const d = ref.sets.crossed, base = { yi: d.yi, vi: d.vi, columns: d, method: "REML", profile: false };
  assert.throws(() => G.fit({ ...base, terms: [] }), /at least one/);
  assert.throws(() => G.fit({ ...base, terms: ["nosuch"] }), /no column "nosuch"/);
  assert.throws(() => G.fit({ ...base, terms: ["rater", "rater"] }), /repeats/);
  assert.throws(() => G.fit({ ...base, terms: ["rater"], columns: { ...d, rater: d.rater.map(() => "same") } }), /one level only/);
  assert.throws(() => G.fit({ ...base, terms: ["rater", "copy"], columns: { ...d, copy: d.rater.map((r) => "x" + r) } }), /same way/);
  assert.throws(() => G.fit({ ...base, terms: ["rater"], vi: d.vi.map((v, i) => (i === 3 ? 0 : v)) }), /Row 4.*greater than 0/);
  assert.throws(() => G.fit({ ...base, terms: ["rater"], mods: { a: d.dose, b: d.dose.map((x) => 2 * x) } }), /collinear/);
});
