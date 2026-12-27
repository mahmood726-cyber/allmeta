// node simulate.cjs [reps=2000] [out=results-sim.json]  -- scenarios and scoring fixed in PREREG.md
"use strict";
const fs = require("fs"), path = require("path"), S = require("../../surrogate-validation/ste-cutoff.js");
const REPS = +(process.argv[2] || 2000), OUT = path.resolve(process.argv[3] || path.join(__dirname, "results-sim.json"));
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const Z = 1.959963984540054;
function trials(sc, k, R) {
  const N = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const sdS = 0.22, sdF = 0.15, b = Math.sqrt(sc.r2) * sdF / sdS, res = sdF * Math.sqrt(1 - sc.r2);
  const y = [], f = [], se = [], tf = [];
  for (let i = 0; i < k; i++) {
    const m = Math.max(30, Math.round(sc.ev * Math.exp(0.5 * N()))), sF = 2 / Math.sqrt(m), sS = 2 / Math.sqrt(1.4 * m);
    let s = 0.27 + sdS * N(), u;
    if (sc.h === "h5") s = 0.27 + (R() < 0.5 ? -1 : 1) * 0.2 + 0.0917 * N();          // variance 0.0484 = 0.22^2
    if (sc.h === "h1") { const c = N() ** 2 + N() ** 2 + N() ** 2; u = res * N() / Math.sqrt(c / 3) / Math.sqrt(3); }
    else if (sc.h === "h3") u = res * (-Math.log(1 - R()) - 1);
    else if (sc.h === "h4") u = res * N() * Math.max(0.2, 1 + (s - 0.27) / 0.44);
    else u = res * N();
    const t = sc.h === "h2" ? 0.8 * Math.max(0, s - 0.2) + 0.07 * N() : 0.17 + b * (s - 0.27) + u;
    const e1 = N(), e2 = 0.5 * e1 + Math.sqrt(0.75) * N();
    y.push(s + sS * e1); f.push(t + sF * e2); se.push(sF); tf.push(t);
  }
  return { y, f, se, tf, d: f.map((x, i) => x / se[i] > Z ? 1 : 0) };
}
function truth(sc, seed) {   // new trials sorted by y -> performance of "y > c" by binary search
  const n = 400000, t = trials(sc, n, rng(seed)), o = Uint32Array.from(t.y.keys()).sort((a, b) => t.y[a] - t.y[b]);
  const ys = Float64Array.from(o, i => t.y[i]), P = new Float64Array(n + 1), H = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { P[i + 1] = P[i] + t.d[o[i]]; H[i + 1] = H[i] + (t.tf[o[i]] <= 0 ? 1 : 0); }
  const nP = P[n], nN = n - nP;
  const at = c => {
    if (c === null) return { se: 0, sp: 1, yo: 0, ac: nN / n, fa: null, harm: null };
    let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (ys[m] > c) hi = m; else lo = m + 1; }
    const tp = nP - P[lo], fp = (n - lo) - tp, se = tp / nP, sp = 1 - fp / nN;
    return { se, sp, yo: se + sp - 1, ac: (tp + nN - fp) / n, fa: n > lo ? fp / (n - lo) : null, harm: n > lo ? (H[n] - H[lo]) / (n - lo) : null };
  };
  let bc = 0, by = -1; for (let i = 0; i < n; i++) { const v = (nP - P[i]) / nP - ((n - i) - (nP - P[i])) / nN; if (v > by) { by = v; bc = ys[i]; } }
  return { at, bestCut: bc, bestY: by, prev: nP / n };
}
function normalCut(y, d) {   // cutpointr::oc_youden_normal (larger = positive)
  const g = q => { const a = y.filter((_, i) => d[i] === q), m = a.reduce((x, z) => x + z, 0) / a.length; return [m, Math.sqrt(a.reduce((x, z) => x + (z - m) ** 2, 0) / (a.length - 1)), a.length]; };
  const [mh, sh, nh] = g(0), [md, sd, nd] = g(1); if (nh < 2 || nd < 2 || !(sh > 0) || !(sd > 0)) return undefined;
  if (Math.abs(sh - sd) < 1e-12) return (mh + md) / 2;
  const c = ((md * sh * sh - mh * sd * sd) - sh * sd * Math.sqrt((mh - md) ** 2 + (sh * sh - sd * sd) * Math.log(sh * sh / (sd * sd)))) / (sh * sh - sd * sd);
  return Math.min(Math.max(...y), Math.max(Math.min(...y), c));   // cutpointr restricts the cut-off to the observed range
}
const list = [];
for (const r2 of [0.2, 0.45, 0.7, 0.9]) for (const ev of [350, 120]) for (const k of [10, 20, 40, 80]) list.push({ set: "main", h: "", r2, ev, k });
for (const h of ["h1", "h2", "h3", "h4", "h5"]) for (const k of [20, 40]) list.push({ set: "wrong", h, r2: 0.45, ev: 350, k });
const ms = a => { a = a.filter(x => x !== null && x !== undefined && isFinite(x)); if (!a.length) return null; const m = a.reduce((x, y) => x + y, 0) / a.length; return [m, Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1) / a.length)]; };
module.exports = { rng, trials, normalCut };
if (require.main === module) {
  const done = []; let T = null, key = "";
  list.forEach((sc, si) => {
    const kk = [sc.h, sc.r2, sc.ev].join(); if (kk !== key) { T = truth(sc, 90000 + si); key = kk; }
    const R = rng(1000 * (si + 1) + 7), q = { roc: [], model: [], normal: [], limit: [] }, D = [], DN = [], DA = [], opt = { roc: [], model: [] }, err = { roc: [], model: [], normal: [] };
    let skipped = 0, none = 0, noLim = 0, noNorm = 0;
    for (let r = 0; r < REPS; r++) {
      const t = trials(sc, sc.k, R), rc = S._roc(t.y, t.d);
      if (!rc) { skipped++; continue; }
      const m = S._modelCut(t.y, t.f, t.se), l = S._limitCut(m.fit, sc.k);
      const each = rc.best.map(b => T.at(b.cut)), avg = {};
      for (const z of ["se", "sp", "yo", "ac", "fa", "harm"]) { const a = each.map(e => e[z]).filter(x => x !== null); avg[z] = a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }
      const M = T.at(m.cut), nc = normalCut(t.y, t.d), Nn = nc === undefined || !isFinite(nc) ? null : T.at(nc);
      if (m.cut === null) none++; if (l === null) noLim++; if (!Nn) noNorm++;
      q.roc.push(avg); q.model.push(M); q.limit.push(T.at(l)); if (Nn) { q.normal.push(Nn); DN.push(M.yo - Nn.yo); err.normal.push((nc - T.bestCut) ** 2); }
      D.push(M.yo - avg.yo); DA.push(M.ac - avg.ac);
      opt.roc.push(rc.youden - avg.yo); if (m.cut !== null) { opt.model.push(m.youden - M.yo); err.model.push((m.cut - T.bestCut) ** 2); }
      const fin = rc.best.filter(b => isFinite(b.cut)); if (fin.length) err.roc.push(fin.reduce((x, b) => x + (b.cut - T.bestCut) ** 2, 0) / fin.length);
    }
    const s = {}; for (const m in q) { s[m] = {}; for (const z of ["yo", "ac", "se", "sp", "fa", "harm"]) s[m][z] = ms(q[m].map(x => x[z])); }
    done.push({ ...sc, reps: REPS, skippedOneClass: skipped, modelNoCut: none, limitNoCut: noLim, normalNoCut: noNorm, prevalence: T.prev, bestYouden: T.bestY, bestCut: T.bestCut,
      dYouden: ms(D), dAccuracy: ms(DA), dYoudenVsNormal: ms(DN), claimedMinusTrue: { roc: ms(opt.roc), model: ms(opt.model) },
      rmseCut: Object.fromEntries(Object.entries(err).map(([m, a]) => [m, Math.sqrt(ms(a)[0])])), perf: s });
    fs.writeFileSync(OUT, JSON.stringify({ reps: REPS, scenarios: done }, null, 1));
    const d = done[done.length - 1]; console.log(kk, sc.k, "skip", skipped, "best", T.bestY.toFixed(3), "roc", s.roc.yo[0].toFixed(3), "dY", d.dYouden.map(x => x.toFixed(4)).join("+-"), "vsN", d.dYoudenVsNormal.map(x => x.toFixed(4)).join("+-"));
  });
}
