/* Head-to-head for the optimal conditional interval (shared/exact-optimal.js). Design fixed before the run, see RESULTS.md.
 *   node sim.cjs run [reps=2000]      one JSON line per scenario in results/sim.jsonl (resumable)
 *   node sim.cjs export [reps=25]     the first data sets of each scenario, with every interval computed here, for r-check.R
 * gmeta "exact1" is computed by exact1-fast.cjs (checked against stored gmeta 2.3-1 output), on the first 500 data sets only. */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const E = require('../../shared/exact-optimal.js'), { exact1 } = require('./exact1-fast.cjs');
const Z = 1.959963984540054, SCEN = [];
for (const measure of ['OR', 'RR']) for (const k of [4, 8, 16]) for (const ratio of [1, 0.5]) for (const risk of [[0.002, 0.01], [0.01, 0.04], [0.05, 0.2]]) for (const alloc of [1, 2])
  SCEN.push({ id: [measure, 'k' + k, 'r' + ratio, 'p' + risk[0], alloc + 'to1'].join('_'), measure, k, ratio, risk, alloc, tau2: 0 });
for (const risk of [[0.002, 0.01], [0.01, 0.04], [0.05, 0.2]]) SCEN.push({ id: 'stress_OR_k8_t0.25_p' + risk[0], measure: 'OR', k: 8, ratio: 0.5, risk, alloc: 1, tau2: 0.25, stress: true });

function rng(seed) {                                            // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const norm = u => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
const binom = (u, n, p) => { let s = 0; for (let i = 0; i < n; i++) if (u() < p) s++; return s; };
function dataset(si, rep) {
  const s = SCEN[si], u = rng(612023 + si * 1000003 + rep * 7919); let redrawn = 0;
  for (;;) {
    const d = [];
    for (let i = 0; i < s.k; i++) {
      const m = 50 + Math.floor(u() * 451), n = m * s.alloc, p0 = s.risk[0] + u() * (s.risk[1] - s.risk[0]), r = s.ratio * Math.exp(s.tau2 ? Math.sqrt(s.tau2) * norm(u) : 0);
      const p1 = s.measure === 'RR' ? r * p0 : r * p0 / (1 - p0 + r * p0);
      d.push({ x: binom(u, n, p1), n, y: binom(u, m, p0), m });
    }
    if (d.some(t => t.x + t.y > 0)) return { d, redrawn };
    redrawn++;
  }
}
const wald = (b, v) => Number.isFinite(b) && v > 0 && Number.isFinite(v) ? [b - Z * Math.sqrt(v), b + Z * Math.sqrt(v)] : null;
// metafor::rma.mh(measure = "OR" / "RR") without any added 1/2, and rma.peto
function mh(d, measure) {
  let R = 0, S = 0, a1 = 0, a2 = 0, a3 = 0, v = 0;
  for (const t of d) {
    const N = t.n + t.m, b = t.n - t.x, e = t.m - t.y;
    if (measure === 'OR') { const r = t.x * e / N, s = b * t.y / N, P = (t.x + e) / N, Q = (b + t.y) / N; R += r; S += s; a1 += P * r; a2 += P * s + Q * r; a3 += Q * s; }
    else { R += t.x * t.m / N; S += t.y * t.n / N; v += (t.n * t.m * (t.x + t.y) - t.x * t.y * N) / (N * N); }
  }
  if (!(R > 0 && S > 0)) return null;
  return wald(Math.log(R / S), measure === 'OR' ? (a1 / (R * R) + a2 / (R * S) + a3 / (S * S)) / 2 : v / (R * S));
}
function peto(d) {
  let o = 0, v = 0;
  for (const t of d) { const N = t.n + t.m, e = t.x + t.y; o += t.x - t.n * e / N; v += t.n * t.m * e * (N - e) / (N * N * (N - 1)); }
  return v > 0 ? wald(o / v, 1 / v) : null;
}
const REPS_EXACT1 = 500;
function intervals(d, measure, withExact1 = true) {
  const f = E.fit(d, { measure }), out = { opt: f.ci };
  if (measure === 'OR') {
    out.strict = f.strict.ci;
    out.peto = peto(d);
    if (withExact1) {
      let g = null; try { g = exact1(d.map(t => t.x), d.map(t => t.n), d.map(t => t.y), d.map(t => t.m), 0.95); } catch (e) { /* counted as no interval */ }
      const ok = c => (c && !Number.isNaN(c[0]) && !Number.isNaN(c[1]) ? c : null);
      out.exact1 = g && ok(g.ci);
    }
  }
  out.mh = mh(d, measure);
  return out;
}
const median = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; };
function runScenario(si, reps) {
  const s = SCEN[si], th = Math.log(s.ratio), res = Object.assign({}, s, { reps, redrawn: 0, n: {}, cover: {}, none: {}, infinite: {}, ratio: {}, pairs: {}, medianWidth: {} }), rat = {}, wid = {};
  for (let r = 0; r < reps; r++) {
    const { d, redrawn } = dataset(si, r); res.redrawn += redrawn;
    const c = intervals(d, s.measure, r < REPS_EXACT1), w0 = c.opt[1] - c.opt[0];
    for (const m of Object.keys(c)) {
      if (!(m in res.cover)) { res.n[m] = res.cover[m] = res.none[m] = res.infinite[m] = 0; rat[m] = []; wid[m] = []; }
      res.n[m]++;
      if (!c[m]) { res.none[m]++; continue; }
      const w = c[m][1] - c[m][0];
      if (c[m][0] <= th && th <= c[m][1]) res.cover[m]++;
      if (!Number.isFinite(w)) { res.infinite[m]++; continue; }
      wid[m].push(w); if (Number.isFinite(w0)) rat[m].push(w0 / w);
    }
  }
  res.trueRatio = s.ratio; for (const m of Object.keys(res.cover)) { res.ratio[m] = median(rat[m]); res.pairs[m] = rat[m].length; res.medianWidth[m] = median(wid[m]); }
  return res;
}
if (require.main === module) {
  const [mode, a] = process.argv.slice(2), dir = path.join(__dirname, 'results'); fs.mkdirSync(dir, { recursive: true });
  if (mode === 'run') {
    const file = path.join(dir, 'sim.jsonl'), done = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l).id) : [];
    SCEN.forEach((s, si) => { if (!done.includes(s.id)) { const t = Date.now(), r = runScenario(si, Number(a || 2000)); r.seconds = Math.round((Date.now() - t) / 1000); fs.appendFileSync(file, JSON.stringify(r) + '\n'); } });
  } else if (mode === 'export') {
    const L = ['scenario,measure,rep,study,x,n,y,m'], I = ['scenario,measure,rep,method,lo,hi'];
    SCEN.forEach((s, si) => { for (let r = 0; r < Number(a || 25); r++) { const { d } = dataset(si, r), c = intervals(d, s.measure, false);
      d.forEach((t, i) => L.push([s.id, s.measure, r, i + 1, t.x, t.n, t.y, t.m].join(',')));
      for (const m of ['strict', 'mh', 'peto']) if (m in c) I.push([s.id, s.measure, r, m].concat(c[m] ? c[m].map(v => (v === Infinity ? 'Inf' : v === -Infinity ? '-Inf' : v)) : ['NA', 'NA']).join(',')); } });
    fs.writeFileSync(path.join(dir, 'datasets.csv'), L.join('\n') + '\n'); fs.writeFileSync(path.join(dir, 'js-intervals.csv'), I.join('\n') + '\n');
  } else throw Error('mode: run or export');
}
module.exports = { SCEN, dataset, intervals, mh, peto, runScenario };
