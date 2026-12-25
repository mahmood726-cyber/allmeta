// Seeded benchmark: how accurate is Guyot reconstruction (the page's engine, = R IPDfromKM 0.1.10 row for row) when the
// "published" curve and at-risk table come from simulated trials whose individual data are known?
//   node benchmark/beyond-r/km-reconstruction/run.mjs [reps=100] [out=results.json]
// Truth = the simulated individual data of each arm (observed KM median, RMST to TAU, events, Cox HR of arm 2 vs arm 1 from
// the same Efron Cox engine the page uses). Reconstruction input = KM read at 1-month steps (plus noise) and a number-at-risk
// table every 6 months, or only the total N. Errors are reconstruction minus truth.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const root = new URL('../../../', import.meta.url);
globalThis.window = undefined; // modules attach to globalThis in Node
require(new URL('shared/km-guyot-v1.js', root).pathname);
require(new URL('km-reconstructor/km-compare.js', root).pathname);
require(new URL('shared/km-total-events-calibrate.js', root).pathname);
const G = globalThis.AlmKmGuyot, C = globalThis.AlmKmCompare, K = globalThis.AlmKmCalibrate;

const REPS = +(process.argv[2] || 100), OUT = process.argv[3] || 'results.json';
const T = 36, TAU = 24, GRID = 1, NARSTEP = 6;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
const weib = (r, shape, scale) => scale * Math.pow(-Math.log(1 - r()), 1 / shape);
const CENS = { // dropout (loss to follow-up) time generators on top of administrative censoring at T
  admin: () => Infinity,
  uniform: (r) => r() < 0.5 ? r() * T : Infinity,
  early: (r) => r() < 0.4 ? -8 * Math.log(1 - r()) : Infinity,
  late: (r) => r() < 0.4 ? T * (1 - Math.pow(r(), 2)) : Infinity,
};
function simArm(r, n, shape, scale, cens) {
  const out = [];
  for (let i = 0; i < n; i++) { const e = weib(r, shape, scale), c = Math.min(T, CENS[cens](r)); out.push(e <= c ? { time: e, event: 1 } : { time: c, event: 0 }); }
  return out;
}
function km(ipd) { // product-limit curve [{t,s}], right-continuous
  const times = [...new Set(ipd.filter(x => x.event).map(x => x.time))].sort((a, b) => a - b); let s = 1; const out = [{ t: 0, s: 1 }];
  const sorted = ipd.slice().sort((a, b) => a.time - b.time); let idx = 0, atRisk = ipd.length;
  for (const t of times) { while (idx < sorted.length && sorted[idx].time < t) { idx++; atRisk--; } const d = ipd.filter(x => x.time === t && x.event).length; s *= (atRisk - d) / atRisk; out.push({ t, s }); }
  return out;
}
const surv = (curve, t) => { let s = 1; for (const p of curve) { if (p.t <= t) s = p.s; else break; } return s; };
const metrics = (ipd) => { const c = km(ipd); const med = G.medianKM(c); let area = 0, prev = 0, ps = 1; for (const p of c) { if (p.t >= TAU) break; area += ps * (p.t - prev); prev = p.t; ps = p.s; } area += ps * (TAU - prev); return { events: ipd.filter(x => x.event).length, median: med, rmst: area, curve: c }; };
const atRisk = (ipd, t) => ipd.filter(x => x.time >= t).length;

function digitise(truth, r, sd) {
  const pts = [{ t: 0, s: 1 }];
  for (let t = GRID; t <= T; t += GRID) { const s = surv(truth, t); pts.push({ t, s: Math.max(0, Math.min(1, s + (sd ? sd * normal(r) : 0))) }); }
  return pts.map(p => ({ t: p.t, s: +p.s.toFixed(4) }));
}
function recon(pts, ipd, useNar, useTot) {
  const risk = []; for (let t = 0; t <= T; t += NARSTEP) { const n = atRisk(ipd, t); if (useNar) risk.push({ t, n }); else if (t === 0) risk.push({ t, n }); }
  const events = ipd.filter(x => x.event).length;
  try { return useTot === 'cal' ? K.reconstructCalibrated(pts, risk, events, 1).ipd : G.reconstruct(pts, risk, useTot ? events : NaN, 1).ipd; } catch (e) { return null; }
}
const SCEN = [];
for (const shape of [1, 1.5]) for (const n of [150, 500]) for (const cens of ['admin', 'uniform', 'early', 'late'])
  for (const sd of [0, 0.005, 0.01, 0.02]) for (const nar of [true, false]) for (const tot of (nar ? [true, false] : [true, false, 'cal'])) SCEN.push({ shape, n, cens, sd, nar, tot });
const out = [];
let k = 0;
for (const sc of SCEN) {
  const r = rng(1000 + k++ * 7919), errs = { events: [], median: [], rmst: [], logHR: [], medianNA: 0 }; let fail = 0;
  const lam0 = 30 / Math.pow(Math.LN2, 1 / sc.shape), HR = 0.7; // control median 30 months (so about half of the control arm has an event by T)
  for (let rep = 0; rep < REPS; rep++) {
    const a0 = simArm(r, sc.n, sc.shape, lam0, sc.cens), a1 = simArm(r, sc.n, sc.shape, lam0 * Math.pow(HR, -1 / sc.shape), sc.cens);
    const t0 = metrics(a0), t1 = metrics(a1);
    const p0 = digitise(t0.curve, r, sc.sd), p1 = digitise(t1.curve, r, sc.sd);
    const i0 = recon(p0, a0, sc.nar, sc.tot), i1 = recon(p1, a1, sc.nar, sc.tot);
    if (!i0 || !i1) { fail++; continue; }
    const m0 = metrics(i0), m1 = metrics(i1);
    for (const [mt, mr] of [[t0, m0], [t1, m1]]) {
      errs.events.push(mr.events - mt.events); errs.rmst.push(mr.rmst - mt.rmst);
      if (Number.isFinite(mt.median) && Number.isFinite(mr.median)) errs.median.push(mr.median - mt.median); else if (Number.isFinite(mt.median) !== Number.isFinite(mr.median)) errs.medianNA++;
    }
    const tc = C.compare(a0, a1).cox, rc = C.compare(i0, i1).cox;
    if (tc.estimable && rc.estimable) errs.logHR.push(rc.beta - tc.beta); else fail++;
  }
  const sum = (a) => a.length ? { n: a.length, bias: a.reduce((x, y) => x + y, 0) / a.length, mae: a.reduce((x, y) => x + Math.abs(y), 0) / a.length, rmse: Math.sqrt(a.reduce((x, y) => x + y * y, 0) / a.length), p95abs: a.map(Math.abs).sort((x, y) => x - y)[Math.floor(0.95 * (a.length - 1))] } : null;
  out.push({ ...sc, reps: REPS, failures: fail, medianMismatchNA: errs.medianNA, events: sum(errs.events), median: sum(errs.median), rmst: sum(errs.rmst), logHR: sum(errs.logHR) });
}
fs.writeFileSync(new URL(OUT, import.meta.url), JSON.stringify({ T, TAU, GRID, NARSTEP, reps: REPS, trueHR: 0.7, controlMedian: 30, results: out }, null, 1));
console.log('done', out.length, 'cells x', REPS, 'reps');
