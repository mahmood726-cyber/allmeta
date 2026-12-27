import { createRequire } from 'node:module';
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
function makeRows({ seed, S, outcomes = ['A'], times = ['t1', 't2'], het = 0.2, multi = true }) {
  const r = rng(seed), rows = []; for (let s = 0; s < S; s++) { const d = (r() - 0.5) * 2 * het; for (const o of outcomes) { const od = (r() - 0.5) * 2 * het; for (const t of times) { if (r() < 0.2 && times.length > 1 && !(t === times[0])) continue; rows.push({ study: 's' + s, time: t, outcome: o, yi: (o === 'A' ? -0.3 : 0.4) + (t === 't2' ? 0.1 : t === 't3' ? -0.05 : 0) + (multi ? d : od) + (r() - 0.5) * 0.3, vi: 0.01 + r() * 0.06 }); } } } return rows;
}
const sets = [];
for (let seed = 1; seed <= 36; seed++) sets.push(makeRows({ seed, S: 2 + (seed % 9), outcomes: seed % 3 ? ['A'] : ['A', 'B'], times: seed % 4 ? ['t1', 't2'] : ['t1', 't2', 't3'], het: seed % 5 === 0 ? 0.0005 : seed % 7 === 0 ? 1.5 : 0.25, multi: seed % 2 === 0 }));
// large and small scales, and one with a RoB shift
sets.push(makeRows({ seed: 91, S: 6 }).map(r => ({ ...r, yi: r.yi * 1e4, vi: r.vi * 1e8 })));
sets.push(makeRows({ seed: 92, S: 6 }).map(r => ({ ...r, yi: r.yi * 1e-4, vi: r.vi * 1e-8 })));
for (let seed = 100; seed < 110; seed++) sets.push(makeRows({ seed, S: 3 + (seed % 3), outcomes: ['A'], times: ['t1'], het: 0.0001 }).map(r => ({ ...r, yi: -0.3 + (r.yi + 0.3) * 0.05, vi: 0.05 })));
export function run(E) {
  const out = { fit: [], fitOV: [] };
  for (const s of sets) { out.fit.push(E.fit(s)); out.fit.push(E.fit(s, { refTime: s[s.length - 1].time })); }
  out.fit.push(E.fit(sets[3].map((r, i) => ({ ...r, rob: i % 2 ? 'high' : 'low' })), { biasMap: { high: 0.3, low: 0 }, biasScale: 1.5 }));
  for (const s of sets.slice(0, 20).concat(sets.slice(36))) { out.fitOV.push(E.fitOutcomeVar(s)); }
  out.fitOV.push(E.fitOutcomeVar(sets[3].map((r, i) => ({ ...r, rob: i % 2 ? 'high' : 'low' })), { biasMap: { high: 0.3, low: 0 }, biasScale: 1.5 }));
  const rr = makeRows({ seed: 4, S: 7, outcomes: ['A', 'B'], times: ['t1', 't2', 't3'] }).map((r, i) => ({ ...r, rob: i % 3 === 0 ? 'high' : i % 3 === 1 ? 'some' : 'low' }));
  out.fit.push(E.fit(rr, { biasMap: { high: 0.4, some: 0.15, low: 0 }, biasScale: 1.5 })); out.fitOV.push(E.fitOutcomeVar(rr, { biasMap: { high: 0.4, some: 0.15, low: 0 }, biasScale: 1.5 }));
  return out;
}
