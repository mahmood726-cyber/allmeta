// Candidate repairs, composed from the stored per-dataset answers. node rule-v2.cjs <js dir> [conditions.json] [from to]
'use strict';
const fs = require('fs'), path = require('path'), { GRID, dataset } = require('./sim.cjs'), MA = require('../../../shared/ma-core.js');
const dir = process.argv[2], conds = process.argv[3] && process.argv[3] !== '-' ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : GRID, FROM = +(process.argv[4] || 1), TO = +(process.argv[5] || 500);
const val = (x) => x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x == null ? NaN : x, Z = 1.959963984540054;
const ok = (r) => r && isFinite(r[0]) && isFinite(r[1]) && isFinite(r[2]);
const tci = (r, df) => { if (!ok(r) || df < 1) return null; const se = (r[2] - r[1]) / (2 * Z), q = MA._qt(0.975, df); return [r[0], r[0] - q * se, r[0] + q * se]; };
const first = (...a) => a.find(ok) || null;
const RULES = {
  suggested: (m) => m.suggested,
  metabin_random_hk: (m) => m.emu_metabin_random_hk,
  umrs_t: (m, f) => first(tci(m.glmm_umrs, f.kUsed - 1), m.emu_metabin_random_hk, m.emu_metabin_common),
  cmel_t: (m, f) => first(tci(m.glmm_cmel, f.kUsed - 1), m.emu_metabin_random_hk, m.emu_metabin_common),
  umfs_t: (m, f) => first(tci(m.glmm_umfs, f.kUsed - 1), m.emu_metabin_random_hk, m.emu_metabin_common),
  // wider of the two: mixed model with t, or meta's Hartung-Knapp (guards against Hartung-Knapp intervals that are too short)
  umrs_t_or_hk_wider: (m, f) => { const a = tci(m.glmm_umrs, f.kUsed - 1), b = m.emu_metabin_random_hk; if (!ok(a)) return first(b, m.emu_metabin_common); if (!ok(b)) return a; return (a[2] - a[1]) >= (b[2] - b[1]) ? a : [a[0], Math.min(a[1], a[0] - (b[2] - b[1]) / 2), Math.max(a[2], a[0] + (b[2] - b[1]) / 2)]; },
};
const out = {};
for (const c of conds) {
  const m = {}; for (const f of fs.readdirSync(dir)) { const g = f.match(/^cell-(\d+)-(\d+)-(\d+)/); if (!g || +g[1] !== c.id) continue; const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const [n, M] of Object.entries(r.methods)) { m[n] = m[n] || {}; M.est.forEach((e, i) => { m[n][r.from + i] = [val(e), val(M.lo[i]), val(M.hi[i])]; }); } }
  if (!m.suggested) continue; const S = {}; for (const n of Object.keys(RULES)) S[n] = { n: 0, ok: 0, cov: 0, w: [], sb: 0 };
  for (let rep = FROM; rep <= TO; rep++) { if (!m.suggested[rep]) continue; const rows = dataset(c, rep), used = rows.filter((r) => !((r.e1 === 0 && r.e0 === 0) || (r.e1 === r.n1 && r.e0 === r.n0))), f = { kUsed: used.length }, at = {}; for (const n of Object.keys(m)) at[n] = m[n][rep];
    for (const [n, fn] of Object.entries(RULES)) { const s = S[n], r = fn(at, f); s.n++; if (!ok(r)) continue; s.ok++; s.sb += r[0] - c.theta; if (r[1] <= c.theta && c.theta <= r[2]) s.cov++; s.w.push(r[2] - r[1]); } }
  out[c.id] = { cell: c, rules: Object.fromEntries(Object.entries(S).map(([n, s]) => [n, { n: s.n, fail: 1 - s.ok / s.n, coverage: s.cov / s.ok, bias: s.sb / s.ok, width: s.w.sort((a, b) => a - b)[Math.floor(s.w.length / 2)] }])) };
}
const C = Object.values(out), band = (s) => s.coverage >= 0.93 && s.coverage <= 0.97 && s.fail <= 0.01;
console.log(`cells ${C.length}, repetitions ${FROM}-${TO}`); console.log('| rule | in band | coverage only in band | lowest coverage | below 0.90 | above 0.99 | cells failing above 1% | median width |');
for (const n of Object.keys(RULES)) { const S = C.map((c) => c.rules[n]), cov = S.map((s) => s.coverage).sort((a, b) => a - b), w = S.map((s) => s.width).sort((a, b) => a - b);
  console.log(`| ${n} | ${S.filter(band).length} | ${S.filter((s) => s.coverage >= 0.93 && s.coverage <= 0.97).length} | ${cov[0].toFixed(3)} | ${S.filter((s) => s.coverage < 0.9).length} | ${S.filter((s) => s.coverage > 0.99).length} | ${S.filter((s) => s.fail > 0.01).length} | ${w[Math.floor(w.length / 2)].toFixed(3)} |`); }
if (process.argv[6]) fs.writeFileSync(process.argv[6], JSON.stringify(out));
