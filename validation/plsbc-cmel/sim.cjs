/* Head-to-head for the Bartlett-corrected CM.EL profile interval. Design fixed before the full run (see RESULTS.md).
 *   node sim.cjs run [reps=1000] [width reps=200]   one JSON line per scenario in results/sim.jsonl (resumable)
 *   node sim.cjs export [reps=100]                  the first data sets of each scenario as CSV for r-check.R
 * Truth: control risk uniform on the stated range, log OR_k ~ N(log 0.7, tau2), equal arms of 50 to 500, binomial counts. */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const P = require('../../rare-events-glmm/profile-bartlett.js'), G = require('../../shared/rare-events-glmm.js');
const THETA = Math.log(0.7), CRIT = 3.841458820694124, Z = 1.959963984540054;
const T975 = { 1: 12.706204736432095, 2: 4.302652729696142, 3: 3.182446305284263, 4: 2.7764451051977987, 5: 2.5705818366147395,
  6: 2.4469118487916806, 7: 2.3646242510102993, 8: 2.306004135033371, 9: 2.2621571627409915 };
const SCEN = [];
for (const k of [3, 5, 10]) for (const tau2 of [0, 0.25, 1]) for (const risk of [[0.005, 0.03], [0.05, 0.2]])
  SCEN.push({ id: `k${k}_t${tau2}_r${risk[0]}`, k, tau2, risk });
function rng(seed) {                                            // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const norm = u => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
const binom = (u, n, p) => { let s = 0; for (let i = 0; i < n; i++) if (u() < p) s++; return s; };
function dataset(si, rep) {
  const s = SCEN[si], u = rng(20261223 + si * 1000003 + rep * 7919), rows = [];
  for (let k = 0; k < s.k; k++) {
    const n = 50 + Math.floor(u() * 451), p0 = s.risk[0] + u() * (s.risk[1] - s.risk[0]);
    const eta = Math.log(p0 / (1 - p0)) + THETA + Math.sqrt(s.tau2) * norm(u);
    rows.push({ label: 'S' + (k + 1), events_T: binom(u, n, 1 / (1 + Math.exp(-eta))), n_T: n, events_C: binom(u, n, p0), n_C: n });
  }
  return rows;
}
// metafor::rma(measure = "OR", method = "REML", test = "knha"): +1/2 in studies with a zero cell, all studies kept.
function hksj(rows) {
  const y = [], v = [];
  for (const r of rows) {
    let a = r.events_T, b = r.n_T - a, c = r.events_C, d = r.n_C - c;
    if (!a || !b || !c || !d) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; }
    y.push(Math.log(a * d / (b * c))); v.push(1 / a + 1 / b + 1 / c + 1 / d);
  }
  const k = y.length, nll = t => {
    let sw = 0, sy = 0, ld = 0; for (let i = 0; i < k; i++) { const w = 1 / (v[i] + t); sw += w; sy += w * y[i]; ld -= Math.log(w); }
    const m = sy / sw; let q = 0; for (let i = 0; i < k; i++) q += (y[i] - m) ** 2 / (v[i] + t);
    return { f: 0.5 * (ld + Math.log(sw) + q), m, q, sw };
  };
  const grid = [0]; for (let x = 1e-4; x < 200; x *= 1.3) grid.push(x);
  let j = 0; grid.forEach((t, i) => { if (nll(t).f < nll(grid[j]).f) j = i; });
  let lo = grid[Math.max(0, j - 1)], hi = grid[Math.min(grid.length - 1, j + 1)];
  for (let i = 0; i < 80; i++) { const a = lo + 0.382 * (hi - lo), b = lo + 0.618 * (hi - lo); if (nll(a).f < nll(b).f) hi = b; else lo = a; }
  let t = (lo + hi) / 2; if (nll(0).f <= nll(t).f) t = 0;
  const r = nll(t), se = Math.sqrt(r.q / (k - 1) / r.sw), h = T975[k - 1] * se;
  return { theta: r.m, tau2: t, lo: r.m - h, hi: r.m + h };
}
const METHODS = ['umfs_z', 'umfs_t', 'cmel_z', 'cmel_t', 'pl', 'plsbc_published', 'plsbc_corrected', 'reml_hksj'];
function analyse(rows, widths) {
  const pr = G.prepare(rows), out = { separated: !!pr.separated, ci: {}, cover: {} };
  let S; try { S = P.setup(rows); } catch (e) { return null; }           // fewer than 2 informative studies
  const put = (m, lo, hi) => { out.ci[m] = [lo, hi]; out.cover[m] = lo <= THETA && THETA <= hi; };
  for (const [name, model] of [['umfs', 'UM.FS'], ['cmel', 'CM.EL']]) {
    const f = G.fitModel(model, rows);
    if (!f.ok) continue;
    const t = T975[f.k - 1]; put(name + '_z', f.theta - Z * f.se_theta, f.theta + Z * f.se_theta); put(name + '_t', f.theta - t * f.se_theta, f.theta + t * f.se_theta);
    if (name === 'umfs') out.fit = f;
  }
  const h = hksj(rows); put('reml_hksj', h.lo, h.hi); out.hksj = h;
  const mx = P.maximum(S), st = P.statistic(S, mx, THETA);
  for (const [m, kind] of [['pl', 'none'], ['plsbc_published', 'published'], ['plsbc_corrected', 'corrected']]) {
    if (widths) { const c = P.interval(S, mx, CRIT, kind); out.ci[m] = [c.lo, c.hi]; }
    out.cover[m] = st.T / P.divisor(st.C, kind) <= CRIT;
  }
  return out;
}
const median = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; };
function runScenario(si, reps, wreps) {
  const res = { ...SCEN[si], reps, wreps, few: 0, separated: 0, common: 0, engineFail: {}, cover: {}, coverSeparated: {}, unbounded: {}, medianWidth: {}, disagree: 0 }, width = {};
  for (const m of METHODS) { res.cover[m] = 0; res.coverSeparated[m] = 0; width[m] = []; res.unbounded[m] = 0; res.engineFail[m] = 0; }
  for (let r = 0; r < reps; r++) {
    const o = analyse(dataset(si, r), r < wreps);
    if (!o) { res.few++; continue; }
    if (o.separated) { res.separated++; for (const m of METHODS) if (o.cover[m]) res.coverSeparated[m]++; continue; }
    if (!METHODS.every(m => m in o.cover)) { METHODS.forEach(m => { if (!(m in o.cover)) res.engineFail[m]++; }); continue; }
    res.common++;                                                  // every method returned something: the common set
    for (const m of METHODS) if (o.cover[m]) res.cover[m]++;
    if (r < wreps) for (const m of METHODS) {
      const [lo, hi] = o.ci[m]; width[m].push(hi - lo); if (!Number.isFinite(hi - lo)) res.unbounded[m]++;
      if (m.startsWith('pl') && (lo <= THETA && THETA <= hi) !== o.cover[m]) res.disagree++;   // interval vs statistic
    }
  }
  for (const m of METHODS) res.medianWidth[m] = median(width[m]);
  return res;
}
if (require.main === module) {
  const [mode, a, b] = process.argv.slice(2), dir = path.join(__dirname, 'results'); fs.mkdirSync(dir, { recursive: true });
  if (mode === 'export') {
    const lines = ['scenario,rep,study,ai,n1i,ci,n2i'];
    SCEN.forEach((s, si) => { for (let r = 0; r < Number(a || 100); r++) dataset(si, r).forEach((x, i) => lines.push([s.id, r, i + 1, x.events_T, x.n_T, x.events_C, x.n_C].join(','))); });
    fs.writeFileSync(path.join(dir, 'datasets.csv'), lines.join('\n') + '\n');
  } else if (mode === 'run') {
    const file = path.join(dir, 'sim.jsonl'), done = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l).id) : [];
    SCEN.forEach((s, si) => {
      if (done.includes(s.id)) return;
      const t = Date.now(), r = runScenario(si, Number(a || 1000), Number(b || 200));
      r.seconds = Math.round((Date.now() - t) / 1000); fs.appendFileSync(file, JSON.stringify(r) + '\n');
    });
  } else throw Error('mode: run or export');
}
module.exports = { SCEN, dataset, analyse, hksj, METHODS, runScenario, THETA };
