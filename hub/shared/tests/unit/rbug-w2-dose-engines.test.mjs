// Wave-2 lane w2-dose of the R-package bug registers: fault classes seen in R meta-analysis packages, tested on the
// engines behind allmeta's dose, survival, multi-outcome, surrogate and rare-event pages.
//   unit dependence  - rescale effects and standard errors (or person-time, or doses) by c: every reported number must
//                      scale as an integer power of c (0 for unit-free numbers, 1 for effects, 2 for variances ...)
//   row order        - reversing or permuting the rows must not change a result
//   arm swap         - swapping the arms must mirror the result
//   parameter count  - an information criterion must count every estimated parameter
// These pin "does not show these specific faults on the tested inputs"; they are not a proof of absence.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
globalThis.window = globalThis;
const req = (f) => require(path.join(root, f));

function rng(seed) { let s = seed >>> 0; const u = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; const n = () => { let a = 0; for (let i = 0; i < 12; i++) a += u(); return a - 6; }; return { u, n }; }
function leaves(o, p, out, seen) {
  if (o == null) return;
  if (typeof o === "number" || typeof o === "boolean") { out[p] = o; return; }
  if (typeof o !== "object" || seen.has(o)) return;
  seen.add(o);
  if (o instanceof Map) o = Object.fromEntries(o);
  for (const k of Object.keys(o)) leaves(o[k], p + "/" + k, out, seen);
}
// likelihood values, iteration counts and optimiser diagnostics legitimately change with the unit
const SKIP = /neg2LogLik|log_likelihood|nodes|eigenSigma|logLik|loglik|\/ll$|\/ll\/|aic|bic|AIC|BIC|deviance|nll|iter|\/f$|grad|gnorm|numericalError|evals|scale$|logDet|const|seed|\/it$|converged|polished/;
// every numeric leaf of run(c) equals the leaf of run(1) times c^m for an integer m in -4..4, within tol
function unitEquivariant(run, cs, tol, skip = SKIP) {
  const L0 = {}; leaves(run(1), "", L0, new Set());
  let n = 0;
  for (const c of cs) {
    const L = {}; leaves(run(c), "", L, new Set());
    for (const p of Object.keys(L0)) {
      if (skip.test(p)) continue;
      const a = L0[p], b = L[p];
      if (typeof a !== "number") continue;
      n++;
      assert.equal(typeof b, "number", `x${c}: ${p} is missing`);
      if (!Number.isFinite(a) || !Number.isFinite(b)) { assert.equal(String(b), String(a), `x${c}: ${p} ${a} became ${b}`); continue; }
      // a variance estimate on its boundary (numerically zero in both units) is not compared digit for digit
      const big = Math.max(1, c * c, 1 / (c * c));
      if (Math.abs(a) < 1e-7 && Math.abs(b) < 1e-7 * big) continue;
      if (a === 0 || b === 0) { assert.ok(Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9 * Math.max(1, c * c, 1 / (c * c)), `x${c}: ${p} ${a} became ${b}`); continue; }
      assert.equal(Math.sign(b), Math.sign(a), `x${c}: ${p} changed sign, ${a} became ${b}`);
      const lr = Math.log(Math.abs(b / a)), m = Math.round(lr / Math.log(c)), dev = Math.abs(Math.exp(lr - m * Math.log(c)) - 1);
      assert.ok(Math.abs(m) <= 4 && dev <= tol, `x${c}: ${p} ${a} became ${b} (not a power of the unit factor; relative gap ${dev})`);
    }
  }
  assert.ok(n > 0, "no numbers compared");
}
function sameNumbers(a, b, tol, skip = /iter|evals|label|study|order|index|\/i$|dropped|grad|gnorm/) {
  const A = {}, B = {}; leaves(a, "", A, new Set()); leaves(b, "", B, new Set());
  let n = 0;
  for (const p of Object.keys(A)) {
    if (skip.test(p) || typeof A[p] !== "number") continue;
    n++;
    if (!Number.isFinite(A[p])) { assert.equal(String(B[p]), String(A[p]), p); continue; }
    assert.ok(Math.abs(A[p] - B[p]) <= tol * Math.max(Math.abs(A[p]), Math.abs(B[p]), 1e-12), `${p}: ${A[p]} against ${B[p]}`);
  }
  assert.ok(n > 0, "no numbers compared");
}
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const CS = [1e-6, 1e-3, 1e-2, 1e2, 1e3, 1e6];
req("shared/ma-core.js");

// ---------- multi-outcome-ma / multivariate-outcomes ----------
{
  const g = rng(11), MO = req("shared/multi-outcome-ma.js"), MV = req("shared/multivariate-outcomes.js");
  const W = [[1, 0.3, 0.2], [0.3, 1, 0.1], [0.2, 0.1, 1]];
  const st3 = [...Array(14)].map(() => { const u = g.n() * 0.3, se = [0.1 + 0.2 * g.u(), 0.1 + 0.2 * g.u(), 0.1 + 0.2 * g.u()]; return { y: [0.4 + u + se[0] * g.n(), -0.2 + 0.5 * u + g.n() * 0.2 + se[1] * g.n(), 0.1 - 0.4 * u + g.n() * 0.2 + se[2] * g.n()], V: W.map((r, a) => r.map((w, b) => w * se[a] * se[b])) }; });
  test("multi-outcome-ma: three-outcome model is unit-free (x1e-6 to x1e6) and row-order free", () => {
    unitEquivariant((c) => MO.fitKvariate(st3.map((s) => ({ y: s.y.map((v) => v * c), V: s.V.map((r) => r.map((v) => v * c * c)) })), 3, {}), CS, 1e-6);
    sameNumbers(MO.fitKvariate(st3, 3, {}), MO.fitKvariate(st3.slice().reverse(), 3, {}), 1e-6);
  });
  const st2 = [...Array(12)].map((_, i) => { const u = g.n() * 0.3, v = 0.6 * u + g.n() * 0.2, se = [0.1 + 0.2 * g.u(), 0.1 + 0.2 * g.u()]; return { label: "s" + i, y: [0.4 + u + se[0] * g.n(), -0.2 + v + se[1] * g.n()], se }; });
  test("multi-outcome-ma: bivariate model is unit-free, also when only the second outcome changes unit", () => {
    unitEquivariant((c) => MO.fitBivariate(st2.map((s) => ({ ...s, y: s.y.map((v) => v * c), se: s.se.map((v) => v * c) })), { rhoWithin: 0.3 }), CS, 1e-6);
    unitEquivariant((c) => MO.fitBivariate(st2.map((s) => ({ ...s, y: [s.y[0], s.y[1] * c], se: [s.se[0], s.se[1] * c] })), { rhoWithin: 0.3 }), CS, 1e-6);
  });
  const mvd = (c) => ({ outcomes: ["a", "b"], studies: st2.map((s) => ({ label: s.label, y: s.y.map((v) => v * c), S: [[s.se[0] ** 2 * c * c, 0.3 * s.se[0] * s.se[1] * c * c], [0.3 * s.se[0] * s.se[1] * c * c, s.se[1] ** 2 * c * c]] })) });
  test("multivariate-outcomes: REML fit, Riley model and profile intervals are unit-free", () => {
    unitEquivariant((c) => MV.fit(mvd(c), { method: "REML" }), CS, 1e-6);
    unitEquivariant((c) => MV.fitRiley(mvd(c), {}), CS, 1e-6);
    unitEquivariant((c) => MV.profileCI(mvd(c), { method: "REML" }), [1e-4, 1e-2, 1e2, 1e5], 1e-6);
  });
}

// ---------- everything-model, quantile-ma, surrogate, spec-collapse, personalised-te, living-rob-pool ----------
{
  const g = rng(7);
  const EM = req("shared/everything-model.js");
  const erows = []; for (let i = 0; i < 10; i++) { const d = g.n() * 0.2; for (const t of ["2019", "2021", "2023"]) for (const o of ["pain", "function"]) { const v = 0.02 + 0.05 * g.u(); erows.push({ study: "S" + i, time: t, outcome: o, yi: (o === "pain" ? 0.3 : -0.1) + d + (t === "2023" ? 0.05 : 0) + Math.sqrt(v) * g.n(), vi: v, rob: ["low", "some", "high"][i % 3] }); } }
  test("everything-model: estimates are unit-free (the converged flag is not compared, see lane notes)", () => {
    unitEquivariant((c) => EM.fit(erows.map((r) => ({ ...r, yi: r.yi * c, vi: r.vi * c * c })), {}), CS, 1e-9);
    unitEquivariant((c) => EM.fitOutcomeVar(erows.map((r) => ({ ...r, yi: r.yi * c, vi: r.vi * c * c })), {}), CS, 1e-9);
  });
  const QM = req("shared/quantile-ma-v1.js");
  const qst = [...Array(8)].map((_, i) => ({ label: "q" + i, est: [0.1, 0.25, 0.5, 0.75, 0.9].map((t) => 1 + 0.8 * t + 0.3 * g.n()), se: [0.3, 0.25, 0.2, 0.25, 0.3].map((v) => v * (0.8 + 0.4 * g.u())) }));
  test("quantile-ma: pooled quantiles are unit-free", () => unitEquivariant((c) => QM.analyze({ quantiles: [0.1, 0.25, 0.5, 0.75, 0.9], studies: qst.map((s) => ({ ...s, est: s.est.map((v) => v * c), se: s.se.map((v) => v * c) })) }), CS, 1e-10));
  const SV = req("shared/surrogate-v1.js"), SB = req("shared/surrogate-bivariate.js");
  const pairs = [...Array(12)].map((_, i) => { const s = -1 + 2 * g.u(), seS = 0.08 + 0.1 * g.u(), seF = 0.1 + 0.15 * g.u(); return { label: "t" + i, s: s + seS * g.n(), f: 0.05 + 0.6 * s + 0.1 * g.n() + seF * g.n(), seS, seF, rho: 0.2 }; });
  const sp = (cs, cf) => pairs.map((p) => ({ ...p, s: p.s * cs, seS: p.seS * cs, f: p.f * cf, seF: p.seF * cf }));
  test("surrogate-validation: weighted regression and bivariate model are unit-free in either endpoint", () => {
    for (const [a, b] of [[1, 0], [0, 1], [1, 1]]) unitEquivariant((c) => SV.analyze({ pairs: sp(a ? c : 1, b ? c : 1) }), CS, 1e-10);
    unitEquivariant((c) => SB.fit({ pairs: sp(c, c) }), CS, 1e-5);
    unitEquivariant((c) => SB.fit({ pairs: sp(c, 1) }), CS, 1e-5);
  });
  req("shared/trimfill.js");
  const SC = req("shared/spec-collapse.js");
  const scst = [...Array(10)].map((_, i) => ({ label: "s" + i, est: 0.3 + 0.2 * g.n(), se: 0.08 + 0.15 * g.u() }));
  test("spec-collapse: every specification is unit-free", () => unitEquivariant((c) => SC.analyze(scst.map((s) => ({ ...s, est: s.est * c, se: s.se * c })), {}), CS, 1e-10));
  const PT = req("shared/personalised-te.js");
  const prow = []; for (let i = 0; i < 12; i++) { const v = 0.01 + 0.04 * g.u(); prow.push({ study: "S" + i, subgroup: ["young", "mid", "old", "frail"][i % 4], yi: [0.5, 0.3, 0.1, -0.1][i % 4] + Math.sqrt(v) * g.n(), vi: v }); }
  test("personalised-te: subgroup predictions are unit-free", () => unitEquivariant((c) => { const f = PT.fit(prow.map((r) => ({ ...r, yi: r.yi * c, vi: r.vi * c * c }))); return { f, p1: PT.predict(f, "old"), p2: PT.predict(f, "unseen") }; }, CS, 1e-10));
  const LR = req("shared/living-rob-pool.js");
  const lrows = [...Array(10)].map((_, i) => { const v = 0.02 + 0.05 * g.u(); return { label: "L" + i, yi: -0.3 + 0.15 * g.n() + Math.sqrt(v) * g.n(), vi: v, published_date: `20${14 + i}-03-01`, rob_history: [{ date: `20${14 + i}-03-01`, rob: ["low", "some", "high"][i % 3] }, { date: "2025-01-01", rob: ["low", "high", "some"][i % 3] }] }; });
  test("living-rob-pool: pooled estimates over time and bias sensitivity are unit-free", () => {
    unitEquivariant((c) => LR.poolOverTime(lrows.map((r) => ({ ...r, yi: r.yi * c, vi: r.vi * c * c })), ["2018-01-01", "2021-01-01", "2026-01-01"], {}), CS, 1e-10);
    unitEquivariant((c) => LR.biasSensitivity(lrows.map((r) => ({ ...r, yi: r.yi * c, vi: r.vi * c * c })), "2026-01-01", {}), CS, 1e-10);
  });
}

// ---------- rate-glmm, beta-binomial, nma-survival-nph, missing-outcome, pooled medians ----------
{
  const g = rng(11), RG = req("shared/rate-glmm.js");
  const x1 = [12, 5, 30, 8, 0, 17, 22, 3], t1 = [1200, 800, 2500, 900, 400, 1500, 2100, 350], x2 = [20, 9, 28, 15, 2, 25, 30, 6], t2 = [1150, 820, 2400, 950, 390, 1480, 2000, 360];
  test("rate-glmm: person-time in days, years or thousands shifts a log rate by exactly log(c) and leaves a rate ratio alone", () => {
    const a = RG.single(x1, t1, {});
    for (const c of [1 / 365.25, 1e-3, 1e3, 1e6]) {
      const b = RG.single(x1, t1.map((v) => v * c), {});
      assert.ok(Math.abs(a.estimate - b.estimate - Math.log(c)) < 1e-6, `x${c}: log rate ${b.estimate}, expected ${a.estimate - Math.log(c)}`);
      assert.ok(rel(b.se, a.se) < 1e-5, `x${c}: SE ${b.se} against ${a.se}`);
      assert.ok(Math.abs(b.tau2 - a.tau2) < 1e-9 || rel(b.tau2, a.tau2) < 1e-5, `x${c}: tau^2 ${b.tau2} against ${a.tau2}`);
      for (const model of ["UM.FS", "UM.RS", "CM.EL"]) {
        const A = RG.ratio(x1, t1, x2, t2, { model }), B = RG.ratio(x1, t1.map((v) => v * c), x2, t2.map((v) => v * c), { model });
        assert.ok(rel(B.estimate, A.estimate) < 1e-5 && rel(B.se, A.se) < 1e-4, `${model} x${c}: ${B.estimate} +- ${B.se} against ${A.estimate} +- ${A.se}`);
      }
    }
  });
  test("rate-glmm: arm swap mirrors the log rate ratio; study order does not matter", () => {
    const perm = [5, 2, 7, 0, 3, 6, 1, 4];
    for (const model of ["UM.FS", "UM.RS", "CM.EL"]) {
      const A = RG.ratio(x1, t1, x2, t2, { model }), B = RG.ratio(x2, t2, x1, t1, { model }), C = RG.ratio(perm.map((i) => x1[i]), perm.map((i) => t1[i]), perm.map((i) => x2[i]), perm.map((i) => t2[i]), { model });
      assert.ok(Math.abs(A.estimate + B.estimate) < 1e-6 && rel(B.se, A.se) < 1e-5, `${model} swap: ${A.estimate} +- ${A.se} against ${B.estimate} +- ${B.se}`);
      assert.ok(rel(C.estimate, A.estimate) < 1e-7 && rel(C.se, A.se) < 1e-6, `${model} order: ${C.estimate} against ${A.estimate}`);
    }
  });
  const BB = req("shared/beta-binomial-ma.js");
  const bb = [...Array(9)].map((_, i) => ({ label: "b" + i, events_T: Math.round(3 + 8 * g.u()), n_T: 60 + Math.round(80 * g.u()), events_C: Math.round(6 + 10 * g.u()), n_C: 60 + Math.round(80 * g.u()) }));
  test("beta-binomial-ma: study order does not matter", () => sameNumbers(BB.fit(bb, {}), BB.fit(bb.slice().reverse(), {}), 1e-6));
  const NPH = req("shared/nma-survival-nph.js");
  const nrows = []; for (const s of ["S1", "S2", "S3", "S4", "S5"]) { const arms = s === "S3" ? ["A", "B", "C"] : s < "S3" ? ["A", "B"] : ["B", "C"]; for (const iv of ["0-6", "6-12", "12-24"]) for (const a of arms) nrows.push({ study: s, treatment: a, interval: iv, events: Math.round(5 + 20 * g.u()), ptime: 300 + 400 * g.u() }); }
  for (const model of ["fe", "re"]) test(`nma-survival-nph (${model}): person-time unit (months, years, x1e6) and row order do not matter`, () => {
    unitEquivariant((c) => NPH.fit(nrows.map((r) => ({ ...r, ptime: r.ptime * c })), { model }), [1 / 12, 1e-3, 1e3, 1e6], 1e-8);
    sameNumbers(NPH.fit(nrows, { model }), NPH.fit(nrows.slice().reverse(), { model }), 1e-8);
  });
  const MI = req("shared/missing-outcome.js"), g5 = rng(5);
  const ms = [...Array(8)].map((_, i) => ({ label: "m" + i, ee: Math.round(10 + 20 * g5.u()), ne: 80 + Math.round(40 * g5.u()), me: Math.round(8 * g5.u()), ec: Math.round(15 + 20 * g5.u()), nc: 80 + Math.round(40 * g5.u()), mc: Math.round(8 * g5.u()) }));
  test("missing-outcome-ma: every method x OR/RR/RD gives the same answer with the studies reversed", () => {
    let n = 0;
    for (const method of MI.METHODS) for (const sm of ["OR", "RR", "RD"]) {
      const o = { method, sm, imor: [2, 2], imorE: 2, imorC: 2 };
      let A; try { A = MI.analyse(ms, o); } catch (e) { continue; }
      sameNumbers(A, MI.analyse(ms.slice().reverse(), o), 1e-12, /iter|evals|label|study|order|index|\/i$|dropped|studies|rows|perStudy/); n++;
    }
    assert.ok(n >= 20, `only ${n} method x measure combinations ran`);
  });
  const PM = req("quantile-ma/pool-medians.js");
  const yi = [...Array(11)].map(() => 10 + 4 * g.n()), wi = yi.map(() => 20 + 50 * g.u());
  test("quantile-ma pooled medians: unit-free, weighted and unweighted", () => {
    for (const na of [true, false]) unitEquivariant((c) => ({ u: PM.poolMed(yi.map((v) => v * c), null, na, 0.95), w: PM.poolMed(yi.map((v) => v * c), wi, na, 0.95) }), CS, 1e-12);
  });
}

// ---------- dose-response-ma: order, information criterion ----------
{
  const DR = req("shared/dose-response.js"), data = req("hub/shared/tests/_dr_data.json");
  const st = data.map((rows, i) => ({ id: "s" + i, rows }));
  test("dose-response-ma: study order and row order within a study do not change the curve", () => {
    for (const model of ["linear", "quadratic", "rcs"]) for (const proc of ["2stage", "1stage"]) {
      const a = DR.fitDR(st, { model, proc, method: "reml", polish: true }).predict([45])[0];
      const b = DR.fitDR(st.slice().reverse(), { model, proc, method: "reml", polish: true }).predict([45])[0];
      const d = DR.fitDR(st.map((s) => ({ ...s, rows: [s.rows[0], ...s.rows.slice(1).reverse()] })), { model, proc, method: "reml", polish: true }).predict([45])[0];
      for (const o of [b, d]) assert.ok(Math.abs(o.logRR - a.logRR) < 1e-6 && Math.abs(o.se - a.se) < 1e-6, `${model} ${proc}: ${o.logRR} +- ${o.se} against ${a.logRR} +- ${a.se}`);
    }
  });
  test("dose-response-ma: AIC counts the curve coefficients plus every between-study covariance parameter", () => {
    for (const [model, q] of [["linear", 1], ["quadratic", 2], ["rcs", 2]]) for (const proc of ["2stage", "1stage"]) for (const method of ["reml", "ml", "fixed"]) {
      const f = DR.fitDR(st, { model, proc, method });
      const npar = q + (method === "fixed" ? 0 : q * (q + 1) / 2);
      assert.ok(Math.abs(f.aic - (-2 * f.logLik + 2 * npar)) < 1e-8, `${model} ${proc} ${method}: AIC ${f.aic}, -2 logLik + 2 x ${npar} = ${-2 * f.logLik + 2 * npar}`);
    }
  });
  const FP = (req("dose-response-ma/fracpol.js"), globalThis.AlmFracPol);
  test("dose-response-ma: a fractional-polynomial curve with fixed powers gives the same prediction in any dose unit", () => {
    const sc = (c) => st.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r, dose: r.dose * c })) }));
    const a = FP.fit(st, [1, 2], {}).predict([45])[0];
    for (const c of [1e-3, 1e-2, 100, 1000]) { const b = FP.fit(sc(c), [1, 2], {}).predict([45 * c])[0]; assert.ok(Math.abs(b.logRR - a.logRR) < 1e-6 && Math.abs(b.se - a.se) < 1e-6, `dose x${c}: ${b.logRR} +- ${b.se} against ${a.logRR} +- ${a.se}`); }
  });
}

// ---------- exact-rare-events: order; km-reconstructor: time unit ----------
{
  const GX = req("shared/gmeta-exact.js");
  test("exact-rare-events: study order does not matter; moderate data mirror under arm swap to the root finder's rule", () => {
    const s = { x: [2, 1, 0, 3, 1, 4], n: [120, 90, 60, 200, 80, 150], y: [5, 3, 2, 6, 1, 9], m: [118, 92, 61, 195, 85, 149] }, p = [4, 2, 0, 5, 1, 3];
    const A = GX.exact1(s.x, s.n, s.y, s.m, {}), B = GX.exact1(s.y, s.m, s.x, s.n, {}), C = GX.exact1(p.map((i) => s.x[i]), p.map((i) => s.n[i]), p.map((i) => s.y[i]), p.map((i) => s.m[i]), {});
    assert.ok(Math.abs(C.mean - A.mean) < 1e-12 && Math.abs(C.ci[0] - A.ci[0]) < 1e-12 && Math.abs(C.ci[1] - A.ci[1]) < 1e-12, "order changes the result");
    assert.ok(Math.abs(A.mean + B.mean) < 5e-3 && Math.abs(A.ci[0] + B.ci[1]) < 5e-3 && Math.abs(A.ci[1] + B.ci[0]) < 5e-3, `swap: ${A.mean} [${A.ci}] against ${B.mean} [${B.ci}]`);
  });
  req("shared/km-guyot-v1.js"); const K = globalThis.AlmKmGuyot;
  test("km-reconstructor: the rebuilt patient times do not depend on the time unit (months, years, days, weeks)", () => {
    const pts = []; let S = 1; for (let t = 0; t <= 36; t += 0.5) { pts.push({ t, s: S }); S *= Math.exp(-0.03 * 0.5 * (1 + 0.2 * Math.sin(t))); }
    const risk = [0, 6, 12, 18, 24, 30, 36].map((t, i) => ({ t, n: [200, 160, 121, 88, 60, 35, 15][i] }));
    const a = K.reconstruct(pts, risk, NaN, 1);
    for (const c of [1 / 12, 1 / 365.25, 7, 30.4375, 0.1, 1e3, 1e6]) {
      const b = K.reconstruct(pts.map((p) => ({ t: p.t * c, s: p.s })), risk.map((r) => ({ t: r.t * c, n: r.n })), NaN, 1);
      assert.equal(b.ipd.length, a.ipd.length);
      a.ipd.forEach((r, i) => { assert.equal(b.ipd[i].event, r.event, `x${c} row ${i}`); assert.ok(Math.abs(b.ipd[i].time / c - r.time) <= 1e-9 * Math.max(1e-9, r.time), `x${c} row ${i}: ${b.ipd[i].time / c} against ${r.time}`); });
    }
  });
}
