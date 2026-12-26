// "Covariance structure between levels" (crossed-ma/struct.js) against saved R output:
// metafor::rma.mv(yi, V, random = ~ inner | outer, struct = ID / CS / HCS / DIAG / UN / AR / HAR / CAR),
// REML and ML, one mean per level or a common mean, with and without correlated sampling errors, and
// the exact optimum of the same likelihood found independently in R with the matrix-form gradient.
// Reference: crossed-ma/validate/struct-reference.R -> struct-reference.json
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "crossed-ma/struct.js"));
const ref = JSON.parse(readFileSync(path.join(root, "crossed-ma/validate/struct-reference.json"), "utf8"));

const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const input = (c, extra = {}) => { const d = ref.sets[c.set]; return { yi: d.yi, vi: d.vi, inner: d.inner, outer: d.outer, struct: c.struct, method: c.method, fixed: c.fixed, rhoW: c.rhoW, test: c.test, ...extra }; };
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const typical = (v) => { const s = [...v].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h] : 0.5 * (s[h - 1] + s[h]); };
const fits = ref.cases.map((c) => ({ c, f: G.fit(input(c)) }));
const withMf = fits.filter(({ c }) => c.metafor);
const unidentified = (p) => /not identified|not estimable/.test(p.note);

test("reference: 22 data sets, eight structures, REML and ML, metafor 4.8", () => {
  assert.equal(ref.versions.metafor, "4.8.0");
  assert.equal(Object.keys(ref.sets).length, 22);
  assert.equal(ref.cases.length, 518);
  assert.deepEqual([...new Set(ref.cases.map((c) => c.struct))].sort(), ["AR", "CAR", "CS", "DIAG", "HAR", "HCS", "ID", "UN"]);
  assert.ok(ref.cases.some((c) => c.method === "ML") && ref.cases.some((c) => c.fixed === "intercept") && ref.cases.some((c) => c.rhoW !== 0) && ref.cases.some((c) => c.test === "t"));
  assert.equal(ref.cases.filter((c) => !c.metafor).length, 6, "cases where metafor stopped with an error");
});

test("the page maximises the same function as metafor: log-likelihood at metafor's own estimates", () => {
  let worst = 0;
  for (const { c } of withMf) {
    const at = G.logLikAt(input(c), arr(c.metafor.tau2), c.struct === "ID" || c.struct === "DIAG" ? [] : arr(c.metafor.rho));
    worst = Math.max(worst, rel(at.logLik, c.metafor.logLik));
    assert.ok(rel(at.logLik, c.metafor.logLik) < 1e-8, `${c.id}: page ${at.logLik}, metafor ${c.metafor.logLik}`);
    assert.ok(rel(c.ll_at_mf, c.metafor.logLik) < 1e-9, `${c.id}: the independent R likelihood agrees with metafor`);
  }
  assert.ok(worst < 1e-8);
});

test("every fit converges (gradient below 1e-10, scaled; two singular unstructured fits 1e-9) and is never below metafor or the R optimum", () => {
  let tight = 0;
  for (const { c, f } of fits) {
    assert.ok(f.converged, `${c.id}: not converged, gradient ${f.gradMax}`);
    assert.ok(f.gradMax < 1e-9, `${c.id}: gradient ${f.gradMax}`);
    if (f.gradMax < 1e-10) tight++;
    const tol = 1e-9 * Math.max(1, Math.abs(c.exact.logLik));
    assert.ok(f.logLik >= c.exact.logLik - tol, `${c.id}: page ${f.logLik} below the R optimum ${c.exact.logLik}`);
    if (c.metafor) assert.ok(f.logLik >= c.metafor.logLik - tol, `${c.id}: page ${f.logLik} below metafor ${c.metafor.logLik}`);
  }
  assert.ok(tight >= 516, `${tight} of ${fits.length} fits with a gradient below 1e-10`);
});

test("metafor stops short of the optimum in some fits, and badly on data in small units; the page does not", () => {
  const gap = withMf.map(({ c, f }) => ({ id: c.id, d: f.logLik - c.metafor.logLik }));
  assert.equal(gap.filter((g) => g.d > 1e-6).length, 6);
  assert.deepEqual(gap.filter((g) => g.d > 1).map((g) => g.id).sort(), ["craft2003-HCS-ML-intercept", "craft2003-HCS-REML-intercept", "sim_tiny3-HCS-ML-intercept", "sim_tiny3-HCS-ML-levels", "sim_tiny3-HCS-REML-intercept", "sim_tiny3-HCS-REML-levels"]);
  assert.deepEqual(ref.cases.filter((c) => !c.metafor).map((c) => c.id).sort(), ["kalaian1996-DIAG-ML-levels", "sim_tiny3-UN-ML-intercept", "sim_tiny3-UN-ML-levels", "sim_tiny3-UN-REML-intercept", "sim_tiny3-UN-REML-levels", "sim_zero3-CS-ML-levels"]);
  for (const c of ref.cases.filter((x) => !x.metafor)) assert.match(c.metafor_error, /did not achieve convergence/);
  // the same data in other units: the page's answer only changes units
  const d = ref.sets.sim_tiny3, base = { inner: d.inner, outer: d.outer, struct: "HCS", fixed: "levels" };
  const a = G.fit({ ...base, yi: d.yi, vi: d.vi }), b = G.fit({ ...base, yi: d.yi.map((y) => y * 1000), vi: d.vi.map((v) => v * 1e6) });
  a.tau2.forEach((t, i) => assert.ok(Math.abs(t * 1e6 - b.tau2[i]) / b.tau2[i] < 1e-7, `tau2[${i}] ${t * 1e6} vs ${b.tau2[i]}`));
  assert.ok(Math.abs(a.rho[0] - b.rho[0]) < 1e-8);
  a.beta.forEach((x, i) => assert.ok(Math.abs(x * 1000 - b.beta[i]) < 1e-7 * Math.abs(b.beta[i])));
});

test("against the exact optimum found in R: log-likelihood, coefficients, standard errors, variances, correlations", () => {
  let n = 0, worstLL = 0, worstPar = 0;
  for (const { c, f } of fits) {
    const e = c.exact;
    if (!(e.grad_max_free < 1e-8)) continue;                 // R's own polish did not settle (listed in the README)
    n++;
    worstLL = Math.max(worstLL, rel(f.logLik, e.logLik));
    assert.ok(rel(f.logLik, e.logLik) < 1e-10, `${c.id}: logLik page ${f.logLik}, R ${e.logLik}`);
    const typ = typical(ref.sets[c.set].vi);
    const flat = f.params.some((p) => unidentified(p)) || f.singularG;      // a flat or singular direction: only the likelihood is unique to full precision
    const tolP = flat ? 1e-5 : 1e-7;
    arr(e.beta).forEach((b, i) => { const d = Math.abs(f.beta[i] - b) / Math.max(Math.abs(b), Math.sqrt(typ)); worstPar = Math.max(worstPar, flat ? 0 : d); assert.ok(d < tolP, `${c.id}: beta[${i}] page ${f.beta[i]}, R ${b}`); });
    arr(e.se).forEach((s, i) => assert.ok(Math.abs(f.se[i] - s) / s < tolP, `${c.id}: se[${i}] page ${f.se[i]}, R ${s}`));
    const tp = f.params.filter((p) => p.kind === "tau2"), rp = f.params.filter((p) => p.kind === "rho");
    arr(e.tau2).forEach((t, i) => { const d = Math.abs(tp[i].estimate - t) / Math.max(t, typ); worstPar = Math.max(worstPar, flat ? 0 : d); assert.ok(d < tolP, `${c.id}: ${tp[i].name} page ${tp[i].estimate}, R ${t}`); });
    if (c.struct !== "ID" && c.struct !== "DIAG") arr(e.rho).forEach((r, i) => { if (unidentified(rp[i])) return; const d = Math.abs(rp[i].estimate - r); worstPar = Math.max(worstPar, flat ? 0 : d); assert.ok(d < tolP * 10, `${c.id}: ${rp[i].name} page ${rp[i].estimate}, R ${r}`); });
  }
  assert.ok(n >= 500, `${n} cases with a settled R optimum`);
  assert.ok(worstLL < 1e-10 && worstPar < 1e-9, `largest differences: logLik ${worstLL}, parameters ${worstPar}`);
});

test("against metafor as printed: coefficients, tests and fit statistics where metafor reached the optimum", () => {
  let n = 0;
  for (const { c, f } of withMf) {
    const m = c.metafor;
    // fit statistics are functions of the log-likelihood and the parameter count: compare them net of the log-likelihood
    for (const k of ["AIC", "BIC", "AICc"]) assert.ok(Math.abs((f[k] + 2 * f.logLik) - (m[k] + 2 * m.logLik)) < 1e-8 * Math.max(1, Math.abs(m[k])), `${c.id}: ${k} penalty page ${f[k] + 2 * f.logLik}, metafor ${m[k] + 2 * m.logLik}`);
    assert.ok(rel(f.QE.statistic, m.QE) < 1e-10 && Math.abs(f.QE.p - m.QEp) < 1e-10, `${c.id}: Q test page ${f.QE.statistic}, metafor ${m.QE}`);
    assert.deepEqual(f.outerPerLevel, arr(m["g.levels.k"]), `${c.id}: outer levels per inner level`);
    if (f.logLik - m.logLik > 1e-7) continue;                 // metafor stopped short of the optimum (counted in the README)
    if (f.params.some((p) => unidentified(p)) || f.singularG) continue;
    n++;
    const typ = Math.sqrt(typical(ref.sets[c.set].vi));
    arr(m.beta).forEach((b, i) => assert.ok(Math.abs(f.beta[i] - b) / Math.max(Math.abs(b), typ) < 1e-4, `${c.id}: beta[${i}] page ${f.beta[i]}, metafor ${b}`));
    arr(m.se).forEach((s, i) => assert.ok(Math.abs(f.se[i] - s) / s < 5e-3, `${c.id}: se[${i}] page ${f.se[i]}, metafor ${s}`));
    arr(m.pval).forEach((pv, i) => assert.ok(Math.abs(f.pval[i] - pv) < 5e-3, `${c.id}: p-value[${i}] page ${f.pval[i]}, metafor ${pv}`));
    arr(m["ci.lb"]).forEach((lb, i) => assert.ok(Math.abs(f.lower[i] - lb) / Math.max(Math.abs(lb), typ) < 5e-3, `${c.id}: ci.lb[${i}]`));
    if (c.fixed === "levels") {
      assert.ok(Math.abs(f.QM.statistic - m.QM) / Math.max(1, m.QM) < 1e-2, `${c.id}: QM page ${f.QM.statistic}, metafor ${m.QM}`);
      assert.deepEqual([f.QM.df].concat(c.test === "t" ? [f.QM.df2] : []), arr(m.QMdf).slice(0, c.test === "t" ? 2 : 1).map(Number), `${c.id}: QM df`);
      if (m.equal) assert.ok(Math.abs(f.equal.statistic - m.equal.QM) / Math.max(1, m.equal.QM) < 1e-2 && Math.abs(f.equal.p - m.equal.QMp) < 5e-3, `${c.id}: equality test page ${f.equal.statistic}, metafor ${m.equal.QM}`);
    }
  }
  assert.ok(n >= 450, `${n} fits compared with metafor's printed estimates`);
});

test("tests on the coefficients are exact given the estimates: Wald, F and t against R at the R optimum", () => {
  // where the page and metafor agree to 1e-9 in the log-likelihood, the tests agree to 1e-5
  let n = 0;
  for (const { c, f } of withMf) {
    const m = c.metafor;
    if (Math.abs(f.logLik - m.logLik) > 1e-11 || f.params.some((p) => unidentified(p)) || f.singularG || c.fixed !== "levels") continue;
    n++;
    assert.ok(Math.abs(f.QM.statistic - m.QM) / Math.max(1, m.QM) < 1e-4, `${c.id}: QM page ${f.QM.statistic}, metafor ${m.QM}`);
    assert.ok(Math.abs(f.QM.p - m.QMp) < 1e-5, `${c.id}: QM p`);
    if (m.equal) assert.ok(Math.abs(f.equal.statistic - m.equal.QM) / Math.max(1, m.equal.QM) < 1e-4, `${c.id}: equality test`);
    arr(m.zval).forEach((z, i) => assert.ok(Math.abs(f.statistic[i] - z) / Math.max(1, Math.abs(z)) < 1e-4, `${c.id}: statistic[${i}]`));
  }
  assert.ok(n >= 20, `${n} fits`);
});

test("profile-likelihood intervals: equal metafor confint, and the profile drops by the chi-square quantile at each limit", () => {
  let n = 0;
  const cut = 3.841458820694124 / 2;
  for (const { c, f } of fits) {
    if (!c.confint) continue;
    for (const ci of c.confint) {
      const p = f.params[ci.index], mine = f.profileInterval(ci.index);
      if (unidentified(p)) continue;
      n++;
      const scale = p.kind === "rho" ? 1 : Math.max(p.estimate, typical(ref.sets[c.set].vi));
      if (ci.lower != null) assert.ok(Math.abs(mine.lower - ci.lower) / scale < 2e-3, `${c.id} ${p.name}: lower page ${mine.lower}, confint ${ci.lower}`);
      if (ci.upper != null && ci.upper !== "Inf" && isFinite(mine.upper)) assert.ok(Math.abs(mine.upper - ci.upper) / Math.max(scale, Math.abs(ci.upper)) < 2e-3, `${c.id} ${p.name}: upper page ${mine.upper}, confint ${ci.upper}`);
      if (!mine.lowerAtBound) assert.ok(Math.abs(f.logLik - f.profileLogLik(p.index, mine.lower) - cut) < 1e-6, `${c.id} ${p.name}: drop at the lower limit`);
      if (!mine.upperAtBound && isFinite(mine.upper)) assert.ok(Math.abs(f.logLik - f.profileLogLik(p.index, mine.upper) - cut) < 1e-6, `${c.id} ${p.name}: drop at the upper limit`);
    }
  }
  assert.ok(n >= 12, `${n} intervals compared`);
});

test("correlated sampling errors: the V matrix equals metafor::vcalc", () => {
  const cs = ref.cases.filter((c) => c.rhoW !== 0);
  assert.ok(cs.length >= 20);
  for (const c of cs) assert.ok(c.vcalc_maxdiff < 1e-15, c.id);
});

test("metafor conventions: a level seen in one study gets variance 0; an unseen pair gets no correlation; boundaries are named", () => {
  const one = fits.find(({ c }) => c.id === "assink2016-HCS-REML-levels").f;
  assert.equal(one.tau2[2], 0);
  assert.match(one.params[2].note, /held at 0: this level occurs in one/);
  assert.equal(one.outerPerLevel[2], 1);
  const un = fits.find(({ c }) => c.id === "assink2016-UN-REML-levels");
  assert.equal(un.f.tau2[2], 0); assert.equal(un.c.metafor.tau2[2], 0);
  assert.match(un.f.params[4].note, /not identified/);
  const bound = fits.find(({ c }) => c.id === "ishak2007-HAR-REML-levels").f;
  assert.equal(bound.rho[0], 1);
  assert.match(bound.params[4].note, /boundary \(the likelihood still rises at 1\)/);
  const zero = fits.find(({ c }) => c.id === "sim_zero3-CS-REML-levels").f;
  if (zero.tau2[0] === 0) { assert.match(zero.params[0].note, /boundary \(estimated as 0\)/); assert.match(zero.params[1].note, /not identified/); }
  // CS / HCS: metafor lets the correlation go below -1/(m-1), where G is not a covariance matrix; the page follows and says so
  const ind = fits.filter(({ f }) => f.indefiniteG).map(({ c }) => c.id);
  assert.deepEqual(ind, ["sim_diag4-HCS-ML-levels"]);
  const iq = fits.find(({ c }) => c.id === "sim_diag4-HCS-ML-levels");
  assert.ok(iq.f.rho[0] < -1 / 3 && Math.abs(iq.f.rho[0] - iq.c.metafor.rho[0]) < 1e-4 && iq.f.tau2.every((t) => t > 0));
  // a pair of levels that never occurs in one study
  const d = { yi: [0.1, 0.3, 0.2, 0.5, 0.4, 0.1, 0.35, 0.6, 0.2, 0.45, 0.15, 0.5], vi: Array(12).fill(0.02), inner: ["a", "b", "a", "b", "a", "b", "a", "c", "a", "c", "a", "c"], outer: ["1", "1", "2", "2", "3", "3", "4", "4", "5", "5", "6", "6"], struct: "UN", fixed: "levels" };
  const f = G.fit(d);
  const bc = f.params.find((p) => p.name === "rho (b, c)");
  assert.equal(bc.estimate, 0); assert.match(bc.note, /not estimable: no outer level has both levels/);
  assert.ok(Number.isNaN(f.profileInterval(f.params.indexOf(bc)).lower));
});

test("input that cannot be analysed is refused with the reason", () => {
  const base = { yi: [0.1, 0.3, 0.2, 0.5, 0.4, 0.1, 0.3, 0.2], vi: [0.02, 0.03, 0.02, 0.03, 0.02, 0.03, 0.02, 0.03], inner: ["a", "b", "a", "b", "a", "b", "a", "b"], outer: ["1", "1", "2", "2", "3", "3", "4", "4"] };
  assert.throws(() => G.fit({ ...base, struct: "AR" }), /inner column must hold numbers/);
  assert.throws(() => G.fit({ ...base, vi: [0.02, 0, 0.02, 0.03, 0.02, 0.03, 0.02, 0.03], struct: "CS" }), /Row 2: the sampling variance must be greater than 0/);
  assert.throws(() => G.fit({ ...base, yi: [0.1, NaN, 0.2, 0.5, 0.4, 0.1, 0.3, 0.2], struct: "CS" }), /Row 2: the effect size is not a number/);
  assert.throws(() => G.fit({ ...base, inner: Array(8).fill("a"), struct: "CS" }), /one level only/);
  assert.throws(() => G.fit({ ...base, rhoW: 1, struct: "CS" }), /between -1 and 1/);
  assert.throws(() => G.fit({ yi: [0.1, 0.3, 0.2, 0.5], vi: [0.02, 0.03, 0.02, 0.03], inner: ["a", "b", "a", "b"], outer: ["1", "1", "2", "2"], struct: "UN", fixed: "levels" }), /Too few rows: 4 effect sizes for 2 fixed effects and 3 variance and correlation parameters/);
  assert.throws(() => G.fit({ ...base, struct: "XX" }), /Unknown covariance structure/);
  assert.equal(G.fit({ ...base, struct: "CS" }).k, 8);
});

test("numeric inner levels are ordered by value; AR uses that order, CAR the distances", () => {
  const d = ref.sets.sim_car4, shuffled = d.yi.map((_, i) => i).sort((a, b) => ((a * 7919) % 101) - ((b * 7919) % 101));
  const pick = (a) => shuffled.map((i) => a[i]);
  for (const struct of ["AR", "CAR", "HAR"]) {
    const a = G.fit({ yi: d.yi, vi: d.vi, inner: d.inner, outer: d.outer, struct, fixed: "levels" });
    const b = G.fit({ yi: pick(d.yi), vi: pick(d.vi), inner: pick(d.inner), outer: pick(d.outer), struct, fixed: "levels" });
    assert.deepEqual(a.levels, ["0", "1", "3", "7"]); assert.deepEqual(b.levels, a.levels);
    assert.ok(Math.abs(a.logLik - b.logLik) < 1e-9, struct);
  }
  const ar = fits.find(({ c }) => c.id === "sim_car4-AR-REML-levels").f, car = fits.find(({ c }) => c.id === "sim_car4-CAR-REML-levels").f;
  assert.ok(Math.abs(ar.logLik - car.logLik) > 1e-3, "unequal spacing: AR and CAR differ");
  assert.ok(Math.abs(car.R[0][3] - Math.pow(car.rho[0], 7)) < 1e-12 && Math.abs(ar.R[0][3] - Math.pow(ar.rho[0], 3)) < 1e-12);
});
