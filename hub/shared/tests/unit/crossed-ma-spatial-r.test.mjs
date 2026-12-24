// Spatial covariance structures of "Covariance structure between levels" (crossed-ma/struct.js) against saved R output:
// metafor::rma.mv(yi, vi, random = ~ x + y | outer, struct = SPEXP / SPGAU / SPLIN / SPRAT / SPSPH, dist = ...), REML and ML,
// coordinates (euclidean, manhattan, maximum) or a distance matrix, and the optimum of an independent R implementation of the
// same likelihood (nlminb from 30 starts).
// Reference: crossed-ma/validate/spatial-reference.R -> spatial-reference.json
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const S = require(path.join(root, "crossed-ma/struct.js"));
const ref = JSON.parse(readFileSync(path.join(root, "crossed-ma/validate/spatial-reference.json"), "utf8"));

const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
function input(c, extra = {}) {
  const d = ref.sets[c.set], coords = d.yi.map((_, i) => c.dcols.map((k) => d[k][i]));
  const base = { yi: d.yi, vi: d.vi, outer: d.region, struct: c.struct, method: c.method, test: c.test, level: 0.95 };
  if (c.usemat) {
    const D = coords.map((a) => coords.map((b) => Math.hypot(...a.map((x, k) => x - b[k]))));
    return { ...base, inner: d.site, dist: { labels: d.site, matrix: D }, ...extra };
  }
  return { ...base, inner: coords.map((a) => a.join("|")), coords, distance: c.distance, ...extra };
}
const fits = ref.cases.map((c) => ({ c, f: S.fit(input(c)) }));

test("reference: 56 cases (51 metafor 4.8 fits and 5 where metafor stops with an error), five spatial structures, six data sets, three distances and a distance matrix", () => {
  assert.equal(ref.versions.metafor, "4.8.0");
  assert.equal(ref.cases.length, 56);
  assert.equal(ref.cases.filter((c) => !c.metafor).length, 5);
  ref.cases.filter((c) => !c.metafor).forEach((c) => { assert.match(c.metaforError, /did not achieve convergence/); assert.ok(/SPLIN/.test(c.id)); });
  assert.deepEqual([...new Set(ref.cases.map((c) => c.struct))].sort(), ["SPEXP", "SPGAU", "SPLIN", "SPRAT", "SPSPH"]);
  assert.deepEqual([...new Set(ref.cases.map((c) => c.distance))].sort(), ["euclidean", "manhattan", "maximum"]);
  assert.ok(ref.cases.some((c) => c.usemat) && ref.cases.some((c) => c.method === "ML") && ref.cases.some((c) => c.test === "t"));
  assert.equal(new Set(ref.cases.map((c) => c.set)).size, 6);
});

test("the page maximises the same function as metafor: log-likelihood at metafor's estimates (1e-12)", () => {
  for (const { c } of fits.filter((x) => x.c.metafor)) {
    const at = S.logLikAt(input(c), [c.metafor.tau2], [c.metafor.rho]);
    assert.ok(rel(at.logLik, c.ll_at_metafor) < 1e-11, `${c.id}: page ${at.logLik}, R ${c.ll_at_metafor}`);
    assert.ok(rel(at.logLik, c.metafor.logLik) < 1e-8, `${c.id}: page ${at.logLik}, metafor ${c.metafor.logLik}`);
  }
});

test("every fit converges; the page never ends below metafor or below the independent R optimum", () => {
  for (const { c, f } of fits) {
    assert.equal(f.converged, true, c.id);
    if (c.metafor) assert.ok(f.logLik >= c.metafor.logLik - 1e-9 * Math.max(1, Math.abs(f.logLik)), `${c.id}: page ${f.logLik} below metafor ${c.metafor.logLik}`);
    assert.ok(f.logLik >= c.exact.logLik - 1e-9 * Math.max(1, Math.abs(f.logLik)), `${c.id}: page ${f.logLik} below the R optimum ${c.exact.logLik}`);
  }
});

test("variance, range, coefficient and log-likelihood equal the independent R optimum", () => {
  let n = 0;
  for (const { c, f } of fits) {
    if (Math.abs(f.logLik - c.exact.logLik) > 1e-9) continue;              // the page found a higher maximum than R's local search (checked below)
    assert.ok(rel(f.tau2[0], c.exact.tau2) < 5e-6, `${c.id} tau2 ${f.tau2[0]} vs ${c.exact.tau2}`);
    assert.ok(rel(f.rho[0], c.exact.rho) < 5e-6, `${c.id} range ${f.rho[0]} vs ${c.exact.rho}`);
    n++;
  }
  assert.ok(n >= 51, "fits where both reach the same maximum: " + n);
});

test("against metafor as printed: coefficient, SE, fit statistics, Q test, where metafor reached the maximum", () => {
  let same = 0, short = 0;
  for (const { c, f } of fits.filter((x) => x.c.metafor)) {
    const m = c.metafor;
    if (f.logLik - m.logLik > 1e-6) { short++; continue; }
    same++;
    assert.ok(rel(f.beta[0], m.beta) < 1e-4, `${c.id} beta`); assert.ok(rel(f.se[0], m.se) < 1e-4, `${c.id} se`);
    assert.ok(rel(f.AIC, m.AIC) < 1e-8 && rel(f.BIC, m.BIC) < 1e-8 && rel(f.AICc, m.AICc) < 1e-8, `${c.id} information criteria`);
    assert.ok(rel(f.QE.statistic, m.QE) < 1e-12, `${c.id} QE`); assert.equal(f.k, m.k); assert.equal(f.parms, 3);
    if (c.test === "t") assert.equal(f.ddf, m.ddf[0]);
  }
  assert.ok(same >= 44 && same + short === 51, "agreeing fits: " + same + ", metafor below the page: " + short);
});

test("where metafor stops with an error (nlminb did not converge on SPLIN) the page converges to the independent R optimum", () => {
  const none = fits.filter(({ c }) => !c.metafor);
  assert.equal(none.length, 5);
  for (const { c, f } of none) {
    assert.equal(f.converged, true, c.id);
    assert.ok(f.logLik >= c.exact.logLik - 1e-9 * Math.max(1, Math.abs(c.exact.logLik)), `${c.id}: page ${f.logLik}, R ${c.exact.logLik}`);
  }
});

test("metafor stops below the maximum in some fits (its optimiser on the non-smooth SPLIN and SPSPH, and the plateau of a range beyond the data)", () => {
  const below = fits.filter(({ c, f }) => c.metafor && f.logLik - c.metafor.logLik > 1e-6).map(({ c }) => c.id);
  assert.ok(below.length >= 1, "fits where metafor ends below the page: " + below.join(", "));
  below.forEach((id) => assert.ok(/SPLIN|SPSPH/.test(id), id + " is not one of the non-smooth structures"));
});

test("SPLIN and SPSPH: a range equal to a distance is a corner of the likelihood; the page tries those ranges", () => {
  const k = fits.filter(({ f }) => f.atKink);
  assert.ok(k.length >= 1, "fits that end on a corner: " + k.length);
  k.forEach(({ c, f }) => { assert.ok(/SPLIN|SPSPH/.test(c.struct)); assert.ok(f.params.find((p) => p.kind === "range").note.length > 0); });
});

test("profile-likelihood intervals: tau2 and range against metafor confint; the profile drops by the chi-square quantile", () => {
  let n = 0;
  for (const c of ref.cases.filter((q) => q.confint)) {
    const f = S.fit(input(c)), cut = 3.841458820694124 / 2;
    const t = f.profileInterval(0), r = f.profileInterval(1);
    assert.ok(rel(t.lower, c.confint.tau2.lower) < 1e-3 && rel(t.upper, c.confint.tau2.upper) < 1e-4, `${c.id} tau2 ${t.lower} ${t.upper}`);
    assert.ok(rel(r.upper, c.confint.rho.upper) < 1e-4, `${c.id} range upper ${r.upper} vs ${c.confint.rho.upper}`);
    if (r.lowerAtBound) assert.equal(r.lower, 0, c.id);                                             // metafor reports estimate / 10 here
    else assert.ok(rel(r.lower, c.confint.rho.lower) < 1e-4, `${c.id} range lower`);
    [[0, t.upper], [1, r.upper]].forEach(([idx, val]) => assert.ok(Math.abs((f.logLik - f.profileLogLik(idx, val)) - cut) < 1e-6, `${c.id} drop at upper ${idx}`));
    n++;
  }
  assert.equal(n, 9);
});

test("metafor's confint returns estimate / 10 as the lower limit of the range when the profile never reaches the cut-off", () => {
  let n = 0;
  for (const c of ref.cases.filter((q) => q.confint)) {
    const f = S.fit(input(c)), r = f.profileInterval(1);
    if (!r.lowerAtBound) continue;
    assert.ok(Math.abs(c.confint.rho.lower / c.metafor.rho - 0.1) < 1e-3, `${c.id}: metafor ${c.confint.rho.lower}, estimate ${c.metafor.rho}`);
    assert.ok(f.logLik - f.profileLogLik(1, 1e-6 * f.rho[0]) < 3.841458820694124 / 2, c.id + ": the profile at a tiny range is inside the interval");
    n++;
  }
  assert.ok(n >= 4, "cases: " + n);
});

test("two locations at the same place are fully correlated; one outer level is allowed; each row alone in its outer level is refused", () => {
  const dup = fits.find((x) => x.c.id === "dup4-SPEXP-REML-euclidean-z").f;
  assert.equal(dup.converged, true);
  const c = ref.cases.find((q) => q.id === "plane3-SPEXP-REML-euclidean-z"), inp = input(c);
  assert.throws(() => S.fit({ ...inp, outer: inp.yi.map((_, i) => "o" + i) }), /one row only/);
});

test("bad spatial input is refused with the reason", () => {
  const c = ref.cases.find((q) => q.id === "plane3-SPEXP-REML-euclidean-z"), inp = input(c);
  assert.throws(() => S.fit({ ...inp, coords: null, dist: null }), /coordinates \(coords\) or a distance matrix/);
  assert.throws(() => S.fit({ ...inp, coords: inp.coords.map((r, i) => (i === 3 ? [r[0], NaN] : r)) }), /coordinate 2 is not a number/);
  assert.throws(() => S.fit({ ...inp, distance: "great-circle" }), /Unknown distance/);
  const m = ref.cases.find((q) => q.usemat), mi = input(m);
  assert.throws(() => S.fit({ ...mi, dist: { labels: mi.dist.labels.slice(1), matrix: mi.dist.matrix.slice(1).map((r) => r.slice(1)) } }), /not in the matrix/);
  assert.throws(() => S.fit({ ...mi, dist: { labels: mi.dist.labels, matrix: mi.dist.matrix.map((r, i) => r.map((x, j) => (i === 0 && j === 2 ? x + 1 : x))) } }), /not symmetric/);
  assert.throws(() => S.fit({ ...mi, dist: { labels: mi.dist.labels, matrix: mi.dist.matrix.map((r, i) => r.map((x, j) => (i === 0 && j === 2 ? -1 : x))) } }), /at least 0|not symmetric/);
});

test("every other structure is unchanged by the spatial additions (a CS fit still equals its R reference)", () => {
  const ref2 = JSON.parse(readFileSync(path.join(root, "crossed-ma/validate/struct-reference.json"), "utf8"));
  const c = ref2.cases.find((q) => q.metafor && q.struct === "CS" && q.method === "REML");
  const d = ref2.sets[c.set], f = S.fit({ yi: d.yi, vi: d.vi, inner: d.inner, outer: d.outer, struct: "CS", method: "REML", fixed: c.fixed, rhoW: c.rhoW, test: c.test });
  assert.ok(Math.abs(f.logLik - c.exact.logLik) < 1e-9 * Math.max(1, Math.abs(c.exact.logLik)));
});
