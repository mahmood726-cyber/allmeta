// Does the calculation tell reviewers when a second rater would reach a different "exclude High risk" conclusion?
// Comparators: the usual reading (full and restricted analyses agree, so the result is called robust) and a free
// baseline, how close the restricted interval's limit is to no difference. Settings, seed, measures fixed before running.
// node validation/b12-rob-fragility/sim.cjs
"use strict";
const fs = require("fs"), path = require("path"), F = require("../../shared/rob-fragility.js"), Core = require("../../shared/ma-core.js");
const REPS = 500, SEED = 20261223, ASSUMED = 0.15;
function rng(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const U = rng(SEED), Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const SECOND = { // how the second rater's High / not High split really differs from the first
  asAssumed: k => Array.from({ length: k }, () => 0.15), twiceAsOften: k => Array.from({ length: k }, () => 0.30),
  someStudiesAmbiguous: k => Array.from({ length: k }, () => (U() < 0.5 ? 0.30 : 0)) };
function concl(y, se, keep) { const a = [], b = []; keep.forEach((q, i) => { if (q) { a.push(y[i]); b.push(se[i] ** 2); } }); if (a.length < 2) return null;
  const f = Core.pool(a, b, { method: "REML" }); return f.ciLo > 0 ? 1 : f.ciHi < 0 ? -1 : 0; }
const rec = {}; Object.keys(SECOND).forEach(s => (rec[s] = []));
let redraws = 0;
for (const k of [6, 9]) for (const mu of [0.1, 0.2, 0.3]) for (const tau of [0, 0.1]) for (let r = 0; r < REPS; r++) {
  let y, se, keep;
  for (;;) { y = []; se = []; keep = []; for (let i = 0; i < k; i++) { const s = Math.sqrt(4 / Math.exp(Math.log(40) + U() * Math.log(20))), high = U() < 0.35; se.push(s); keep.push(!high); y.push(mu + (high ? 0.2 : 0) + tau * Z() + s * Z()); }
    const m = keep.filter(Boolean).length; if (m >= 2 && m < k) break; redraws++; }
  const a = F.analyse({ y, se, keep, d: ASSUMED, maxFlips: 1 }), zGap = Math.min(Math.abs(a.base.lo), Math.abs(a.base.hi)) / ((a.base.hi - a.base.lo) / 3.92);
  for (const s in SECOND) { const p = SECOND[s](k), c = concl(y, se, keep.map((q, i) => (U() < p[i] ? !q : q))); if (c === null) continue;
    rec[s].push({ differs: c !== a.base.conclusion, usual: a.all.conclusion !== a.base.conclusion ? 1 : 0, one: a.fragility === 1 ? 1 : 0, p: a.pChange / (1 - a.pNone), gap: -zGap }); }
}
function auc(rows, key) { const s = rows.slice().sort((x, y) => x[key] - y[key]); let i = 0, sum = 0, n1 = 0; while (i < s.length) { let j = i; while (j < s.length && s[j][key] === s[i][key]) j++; const rank = (i + j + 1) / 2; for (; i < j; i++) if (s[i].differs) { sum += rank; n1++; } }
  return (sum - n1 * (n1 + 1) / 2) / (n1 * (s.length - n1)); }
const rate = (r) => ({ n: r.length, differs: +(r.filter(x => x.differs).length / r.length).toFixed(4), mcse: +Math.sqrt(r.filter(x => x.differs).length / r.length * (1 - r.filter(x => x.differs).length / r.length) / r.length).toFixed(4) });
const out = {};
for (const s in rec) { const r = rec[s], ok = r.filter(x => !x.usual);
  out[s] = { overall: rate(r), calledRobustByUsualReading: rate(ok), ofThoseOneRatingFromChange: rate(ok.filter(x => x.one)), ofThoseMoreThanOne: rate(ok.filter(x => !x.one)),
    auc: { usualReading: +auc(r, "usual").toFixed(3), fragilityIsOne: +auc(r, "one").toFixed(3), probability: +auc(r, "p").toFixed(3), distanceBaseline: +auc(r, "gap").toFixed(3) },
    meanPredicted: +(r.reduce((a, x) => a + x.p, 0) / r.length).toFixed(4) }; }
fs.writeFileSync(path.join(__dirname, "sim.json"), JSON.stringify({ seed: SEED, repsPerCell: REPS, assumedDisagreement: ASSUMED, redraws, results: out }, null, 1) + "\n");
console.log(JSON.stringify(out, null, 1));
