// Random effects with a known correlation matrix (shared/crossed-ma.js, input.R) against saved R output:
// metafor::rma.mv(yi, vi, random = list(~ 1 | a, ~ 1 | a2, ...), R = list(a = Rmat)), the way a phylogenetic or
// kinship matrix enters a meta-analysis, REML and ML, with and without moderators, and the exact optimum of the
// same likelihood found independently in R with the matrix-form gradient.
// Reference: crossed-ma/validate/crossed-ma-known-reference.R -> crossed-ma-known-reference.json
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/crossed-ma.js"));
const ref = JSON.parse(readFileSync(path.join(root, "crossed-ma/validate/crossed-ma-known-reference.json"), "utf8"));

const Rof = (c) => Object.fromEntries(Object.entries(c.withR || {}).map(([term, key]) => [term, ref.matrices[key]]));
const input = (c, extra = {}) => {
  const d = ref.sets[c.set];
  return { yi: d.yi, vi: d.vi, columns: d, terms: c.terms, R: Rof(c), mods: c.mods ? Object.fromEntries(c.mods.map((m) => [m, d[m]])) : null, method: c.method, test: c.test, level: c.level, profile: false, ...extra };
};
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
function close(a, b, tol, what) { assert.ok(rel(a, b) <= tol, `${what}: page ${a}, R ${b}, relative difference ${rel(a, b).toExponential(2)} > ${tol}`); }
const fits = ref.cases.map((c) => ({ c, f: G.fit(input(c)) }));

test("reference: 26 metafor 4.8 fits on 5 data sets with 7 known matrices (exponential, block, random correlation, diagonal 2, extra labels)", () => {
  assert.equal(ref.cases.length, 26);
  assert.equal(ref.versions.metafor, "4.8.0");
  assert.equal(new Set(ref.cases.map((c) => c.set)).size, 5);
  assert.equal(Object.keys(ref.matrices).length, 7);
  assert.ok(ref.cases.some((c) => Object.keys(c.withR).length === 2) && ref.cases.some((c) => c.mods) && ref.cases.some((c) => c.method === "ML") && ref.cases.some((c) => c.test === "t"));
});

test("every fit converges with a vanishing gradient (or a negative one on the zero boundary)", () => {
  for (const { c, f } of fits) {
    assert.equal(f.converged, true, c.id);
    f.sigma2.forEach((s, j) => {
      if (s > 0) assert.ok(Math.abs(f.gradient[j]) * s < 1e-10, `${c.id} term ${j}: gradient ${f.gradient[j]}`);
      else assert.ok(f.gradient[j] <= 0, `${c.id} term ${j}: on the boundary with gradient ${f.gradient[j]}`);
    });
  }
});

test("variance components, coefficients, standard errors and log-likelihood equal the exact R optimum (1e-10)", () => {
  let worst = 0;
  for (const { c, f } of fits) {
    const e = c.exact;
    f.sigma2.forEach((s, j) => { close(s, e.sigma2[j], 1e-10, `${c.id} sigma2[${j}]`); worst = Math.max(worst, rel(s, e.sigma2[j])); });
    f.beta.forEach((b, j) => { close(b, e.beta[j], 1e-10, `${c.id} beta[${j}]`); close(f.se[j], e.se[j], 1e-10, `${c.id} se[${j}]`); });
    close(f.logLik, e.logLik, 1e-11, c.id + " logLik");
  }
  assert.ok(worst < 1e-10);
});

test("the same against metafor as printed, never below it", () => {
  for (const { c, f } of fits) {
    const m = c.metafor;
    f.sigma2.forEach((s, j) => close(s, m.sigma2[j], 1e-5, `${c.id} sigma2[${j}]`));
    f.beta.forEach((b, j) => {
      close(b, m.beta[j], 1e-6, `${c.id} beta[${j}]`); close(f.se[j], m.se[j], 1e-5, `${c.id} se[${j}]`);
      close(f.pval[j], m.pval[j], 1e-5, `${c.id} pval[${j}]`); close(f.lower[j], m["ci.lb"][j], 1e-5, `${c.id} ci.lb[${j}]`); close(f.upper[j], m["ci.ub"][j], 1e-5, `${c.id} ci.ub[${j}]`);
    });
    close(f.logLik, m.logLik, 1e-7, c.id + " logLik"); close(f.AIC, m.AIC, 1e-7, c.id + " AIC"); close(f.BIC, m.BIC, 1e-7, c.id + " BIC"); close(f.AICc, m.AICc, 1e-7, c.id + " AICc");
    assert.ok(f.logLik >= m.logLik - 1e-10, c.id + ": the page's optimum is not below metafor's");
    close(f.QE.statistic, m.QE, 1e-12, c.id + " QE");
    if (c.mods) close(f.QM.statistic, m.QM, 1e-6, c.id + " QM");
    if (c.test === "t") assert.equal(f.ddf, m.ddf[0]);
  }
});

test("log-likelihood and gradient at metafor's estimates equal R's independent matrix-form values", () => {
  for (const { c } of fits) {
    const at = G.logLikAt(input(c), c.metafor.sigma2);
    close(at.logLik, c.exact.logLikAtMetafor, 1e-11, c.id + " logLik");
    at.gradient.forEach((g, j) => close(g, c.exact.gradientAtMetafor[j], 1e-7, `${c.id} gradient[${j}]`));
  }
});

test("profile-likelihood intervals equal metafor confint within its root tolerance, and the profile drops by the chi-square quantile", () => {
  let n = 0;
  for (const c of ref.cases.filter((q) => q.confint)) {
    const f = G.fit(input(c, { profile: true })), cut = G._dist.qchisq(c.level, 1);
    f.terms.forEach((t, j) => {
      const r = c.confint[j];
      close(t.lower, r.lower, 1e-4, `${c.id} lower[${j}]`); close(t.upper, r.upper, 1e-4, `${c.id} upper[${j}]`);
      if (t.lower > 0) close(f.profileDeviance(j, t.lower), cut, 1e-7, `${c.id} deviance at lower[${j}]`);
      close(f.profileDeviance(j, t.upper), cut, 1e-7, `${c.id} deviance at upper[${j}]`);
      n++;
    });
  }
  assert.ok(n >= 7, "intervals compared: " + n);
});

test("an identity matrix is the same model as no matrix; scaling the matrix by c divides the variance by c", () => {
  const c = ref.cases.find((q) => q.id === "sim-species-R-REML"), d = ref.sets[c.set], f0 = fits.find((x) => x.c === c).f;
  const labels = ref.matrices.sim.labels, I = labels.map((_, i) => labels.map((__, j) => (i === j ? 1 : 0)));
  const one = { ...input(c), terms: ["species"] }, plain = G.fit({ ...one, R: null }), withI = G.fit({ ...one, R: { species: { labels, matrix: I } } });
  close(withI.logLik, plain.logLik, 1e-12, "logLik"); close(withI.sigma2[0], plain.sigma2[0], 1e-9, "sigma2");
  const M3 = ref.matrices.sim.matrix.map((row) => row.map((x) => 3 * x)), f3 = G.fit({ ...input(c), R: { species: { labels, matrix: M3 } } });
  close(f3.sigma2[0], f0.sigma2[0] / 3, 1e-8, "sigma2 / 3"); close(f3.logLik, f0.logLik, 1e-10, "logLik"); close(f3.beta[0], f0.beta[0], 1e-9, "beta");
  assert.equal(d.species.length, d.yi.length);
});

test("the order of the rows and of the matrix labels does not change the result", () => {
  const c = ref.cases.find((q) => q.id === "sim-species-R-obs-REML"), d = ref.sets[c.set], f0 = fits.find((x) => x.c === c).f;
  const perm = d.yi.map((_, i) => i).sort((a, b) => ((a * 7919) % 97) - ((b * 7919) % 97));
  const cols = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, perm.map((i) => v[i])]));
  const m = ref.matrices.sim, idx = m.labels.map((_, i) => i).reverse();
  const R = { species: { labels: idx.map((i) => m.labels[i]), matrix: idx.map((i) => idx.map((j) => m.matrix[i][j])) } };
  const f = G.fit({ yi: cols.yi, vi: cols.vi, columns: cols, terms: c.terms, R, method: "REML", profile: false });
  close(f.logLik, f0.logLik, 1e-11, "logLik"); close(f.beta[0], f0.beta[0], 1e-10, "beta");
  assert.deepEqual(f.terms.map((t) => t.name), f0.terms.map((t) => t.name));
  f.sigma2.forEach((s, j) => close(s, f0.sigma2[j], 1e-9, "sigma2 " + j));
});

test("variance shares count the known matrix by its average diagonal", () => {
  const c = ref.cases.find(q => q.id === "sim-species-R-REML"), m = ref.matrices[c.withR.species];
  const f = G.fit({ ...input(c), R: { species: { labels: m.labels, matrix: m.matrix.map(row => row.map(v => 2 * v)) } } });
  assert.ok(f.sigma2[0] > 0, "a zero variance would not exercise the diagonal weighting");
  const sum = f.terms.reduce((a, t) => a + t.sigma2 * (t.knownCorrelation ? 2 : 1), 0);
  assert.ok(f.terms[0].knownCorrelation && !f.terms[1].knownCorrelation);
  close(f.I2total, 100 * sum / (sum + f.typicalVariance), 1e-9, "I2 total");
});

test("a bad matrix is refused with the reason", () => {
  const c = ref.cases.find((q) => q.id === "sim-species-R-REML"), m = ref.matrices.sim;
  const run = (R) => G.fit({ ...input(c), R });
  assert.throws(() => run({ species: { labels: m.labels.slice(1), matrix: m.matrix.slice(1).map((r) => r.slice(1)) } }), /level "sp1" of the data is not in the matrix/);
  assert.throws(() => run({ species: { labels: m.labels, matrix: m.matrix.map((r, i) => r.map((x, j) => (i === 0 && j === 1 ? x + 0.1 : x))) } }), /not symmetric/);
  assert.throws(() => run({ species: { labels: m.labels, matrix: m.matrix.map((r) => r.slice(1)) } }), /not square/);
  assert.throws(() => run({ species: { labels: m.labels, matrix: m.matrix.map((r, i) => r.map((x, j) => (i === 2 && j === 2 ? 0 : x))) } }), /diagonal entry .* must be greater than 0|not positive definite|not symmetric/);
  assert.throws(() => run({ species: { labels: m.labels, matrix: m.matrix.map((r, i) => r.map((x, j) => (i === 1 && j === 0 ? "a" : x))) } }), /not a number/);
  const dup = m.matrix.map((r) => r.slice()); for (let j = 0; j < dup.length; j++) { dup[1][j] = dup[0][j]; dup[j][1] = dup[j][0]; }
  assert.throws(() => run({ species: { labels: m.labels, matrix: dup } }), /not positive definite/);
  assert.throws(() => run({ species: { labels: [...m.labels.slice(1), m.labels[1]], matrix: m.matrix } }), /appears twice/);
  assert.throws(() => G.fit({ ...input(c), terms: ["species:species2"], R: { "species:species2": { labels: m.labels, matrix: m.matrix } } }), /only a term on one column/);
});

test("the same column twice is allowed only when one of the two terms has a matrix", () => {
  const c = ref.cases.find((q) => q.id === "sim-species-R-REML");
  assert.throws(() => G.fit({ ...input(c), R: null }), /same way/);
  assert.ok(G.fit(input(c)).converged);
});
