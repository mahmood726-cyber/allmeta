// Candidate rules for the second repair, scored on data already used (never on the last fresh test).
// node cand2.cjs   (reads fresh-results.json for R's arms on the same datasets)
'use strict';
const fs = require('fs'), path = require('path'), { GRID, dataset } = require('./sim.cjs'), MA = require(path.join(__dirname, '../../../shared/ma-core.js'));
const FRESH = JSON.parse(fs.readFileSync(path.join(__dirname, 'fresh-conditions.json'), 'utf8')), Z = 1.959963984540054;
function prep(rows, tacc) { const y = [], v = [];
  for (const r of rows) { let a = r.e1, b = r.n1 - r.e1, c = r.e0, d = r.n0 - r.e0; if ((a === 0 && c === 0) || (b === 0 && d === 0)) continue;
    if (a === 0 || b === 0 || c === 0 || d === 0) { const kt = tacc ? r.n1 / (r.n1 + r.n0) : 0.5, kc = 1 - kt; a += kt; b += kt; c += kc; d += kc; } y.push(Math.log(a * d / (b * c))); v.push(1 / a + 1 / b + 1 / c + 1 / d); }
  return { y, v }; }
const rule = (tacc, two) => (rows) => { const { y, v } = prep(rows, tacc); if (!y.length) return null;
  if (y.length === 1) { const s = Math.sqrt(v[0]); return [y[0], y[0] - Z * s, y[0] + Z * s]; }
  const f = MA.pool(y, v, { method: 'REML', knha: y.length > 2 || two === 'hk' }); return [f.mu, f.ciLo, f.ciHi]; };
const CAND = { single_cc05: rule(false, 'wald'), single_tacc: rule(true, 'wald'), single_tacc_hk2: rule(true, 'hk'), single_cc05_hk2: rule(false, 'hk') };
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'fresh-results.json'), 'utf8')).cells, byR = {}; for (const c of R) (byR[c.arm] = byR[c.arm] || {})[c.id] = c;
const sets = [['a', GRID, 501, 1500], ['b', FRESH, 1, 1000]], inBand = (s) => s.coverage >= 0.93 && s.coverage <= 0.97 && s.fail <= 0.01;
for (const [set, cells, from, to] of sets) { const T = {}; for (const n in CAND) T[n] = { inBand: 0, below90: 0, above99: 0, min: 1, minCell: 0, maxFail: 0, w: [] };
  for (const c of cells) { const acc = {}; for (const n in CAND) acc[n] = { n: 0, ok: 0, cov: 0, w: [] };
    for (let rep = from; rep <= to; rep++) { const rows = dataset(c, rep).map((r) => ({ e1: r.events_T ?? r.e1, n1: r.n_T ?? r.n1, e0: r.events_C ?? r.e0, n0: r.n_C ?? r.n0 }));
      for (const n in CAND) { const A = acc[n]; A.n++; let r = null; try { r = CAND[n](rows); } catch (e) {} if (!r || !r.every(isFinite)) continue; A.ok++; if (r[1] <= c.theta && c.theta <= r[2]) A.cov++; A.w.push(r[2] - r[1]); } }
    for (const n in CAND) { const A = acc[n], s = { coverage: A.cov / A.ok, fail: 1 - A.ok / A.n }, t = T[n]; A.w.sort((x, y) => x - y); t.w.push(A.w[A.w.length >> 1]); if (inBand(s)) t.inBand++; if (s.coverage < 0.9) t.below90++; if (s.coverage > 0.99) t.above99++; if (s.coverage < t.min) { t.min = s.coverage; t.minCell = c.id; } t.maxFail = Math.max(t.maxFail, s.fail); } }
  console.log('set', set, cells.length, 'settings');
  for (const n in CAND) { const t = T[n]; t.w.sort((x, y) => x - y); console.log(' ', n.padEnd(18), 'in band', t.inBand, '<0.90:', t.below90, '>0.99:', t.above99, 'min', t.min.toFixed(3), '(' + t.minCell + ')', 'max no answer', (100 * t.maxFail).toFixed(1) + '%', 'median width', t.w[t.w.length >> 1].toFixed(2)); }
  for (const a of ['iv_reml_wald', 'emu_metabin_common', 'emu_metabin_random', 'emu_metabin_random_hk']) { const cs = cells.map((c) => byR[a][c.id]); console.log(' ', a.padEnd(22), 'in band', cs.filter(inBand).length, 'min', Math.min(...cs.map((x) => x.coverage)).toFixed(3)); } }
