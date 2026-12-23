// node simulate.cjs <reps> <seed> <sd>   see PROTOCOL.md;   node simulate.cjs table   prints the tables of RESULTS.md
const fs = require('fs'), path = require('path'), M = ['netmeta', 'NMA', 'averaged'];
if (process.argv[2] === 'table') {
  const c = {};
  for (const f of fs.readdirSync(__dirname).filter((f) => /^results-.*json$/.test(f))) for (const r of JSON.parse(fs.readFileSync(path.join(__dirname, f)))) {
    const o = c[[r.sd, r.k, r.tau2]] ||= { ...r, n: 0, s: r.s.map((x) => x.map(() => 0)), d: [[0, 0], [0, 0]] };
    o.n += r.n; r.s.forEach((x, i) => x.forEach((y, j) => { o.s[i][j] += y; })); r.d.forEach((x, i) => x.forEach((y, j) => { o.d[i][j] += y; }));
  }
  const L = Object.values(c).sort((a, b) => a.sd - b.sd || a.k - b.k || a.tau2 - b.tau2);
  const diff = (o, i) => { const m = o.d[i][0] / o.n; return [m, Math.sqrt((o.d[i][1] / o.n - m * m) / o.n)]; }, sh = ([m, s]) => (m > 0 ? '+' : '') + m.toFixed(3) + ' (' + s.toFixed(3) + ')';
  console.log('| SD of effects | Trials | tau^2 | netmeta | NMA | Averaged | Averaged - netmeta (SE) | Averaged - NMA (SE) | Right when >= 90%: netmeta | NMA | Averaged |\n|' + '---|'.repeat(11));
  for (const o of L) console.log('| ' + [o.sd, o.k, o.tau2, ...o.s.map((x) => (x[0] / o.n).toFixed(3)), sh(diff(o, 0)), sh(diff(o, 1)), ...o.s.map((x) => (100 * x[3] / x[2]).toFixed(0) + '% of ' + x[2])].join(' | ') + ' |');
  for (const [name, set] of [['all', L], ['tau^2 > 0', L.filter((o) => o.tau2 > 0)], ['tau^2 = 0', L.filter((o) => o.tau2 === 0)]]) {
    const n = set.reduce((s, o) => s + o.n, 0), sum = (f) => set.reduce((s, o) => s + f(o), 0);
    const pd = (i) => { const d = set.map((o) => diff(o, i)); return [d.reduce((s, x) => s + x[0], 0) / d.length, Math.sqrt(d.reduce((s, x) => s + x[1] ** 2, 0)) / d.length]; };
    console.log(name + ':', set.length, 'settings,', n, 'networks; log', M.map((_, i) => (sum((o) => o.s[i][0]) / n).toFixed(3)).join(' '), '; Brier', M.map((_, i) => (sum((o) => o.s[i][1]) / n).toFixed(3)).join(' '),
      '; averaged - netmeta', sh(pd(0)), '; averaged - NMA', sh(pd(1)), '; right when >= 90%:', M.map((_, i) => (100 * sum((o) => o.s[i][3]) / sum((o) => o.s[i][2])).toFixed(1) + '% of ' + sum((o) => o.s[i][2])).join(', '));
  }
  process.exit();
}
const E = globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js'), PI = globalThis.AlmNmaPrediction = require('../../nma/prediction-panel.js');
const RK = require('../../nma/ranking-panel.js'), KR = require('./kenward-roger.cjs');
const reps = +process.argv[2], seed = +process.argv[3], sd = +process.argv[4], N = 4000, T = 'ABCD';
let a = (seed * 7919 + Math.round(sd * 1e4)) >>> 0;
const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const arm = () => { for (;;) { const z = Z(), v = 0.125 * z * z; if (v > 0.0045 && v < 0.3) return v; } }, z = RK._draws(N, 3, 7), out = [];
for (const k of [6, 10, 20]) for (const tau2 of [0, 0.05, 0.2]) {
  // s: log score, Brier score, networks with a treatment given >= 90%, of those right; d: sum and sum of squares of the paired difference
  const o = { sd, k, tau2, n: 0, redrawn: 0, s: M.map(() => [0, 0, 0, 0]), d: [[0, 0], [0, 0]] };
  while (o.n < reps) {
    const th = [0, 0, 0, 0].map(() => sd * Z()), rows = [], par = [0, 1, 2, 3], f = (x) => (par[x] === x ? x : f(par[x]));
    for (let s = 0; s < k; s++) {
      const m = s % 3 ? 2 : 3, set = [0, 1, 2, 3].map((i) => [U(), i]).sort((p, q) => p[0] - q[0]).slice(0, m).map((p) => p[1]).sort(), v = arm(), y = set.map((t) => th[t] + Math.sqrt(tau2 / 2 + v) * Z());
      for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { rows.push({ study: 's' + s, t1: T[set[i]], t2: T[set[j]], est: y[j] - y[i], se: Math.sqrt(2 * v) }); par[f(set[i])] = f(set[j]); }
    }
    if (![1, 2, 3].every((x) => f(x) === f(0))) { o.redrawn++; continue; }
    const d = E.fit(rows, { model: 're', method: 'DL', ref: 'A' }), r = E.fit(rows, { model: 're', method: 'REML', ref: 'A' });
    if (!d.ok || !r.ok) throw new Error(d.error || r.error);
    if (d.df < 2) { o.redrawn++; continue; }
    const asm = E.assemble(E.buildStudies(rows).studies, d.treatments, 'A'), grid = PI.tauGrid(asm, asm.y || asm.Y, d.df, 0.1).filter((g) => g.p > 0);
    const P = [[{ p: 1, d: d.d, C: d.cov }], [{ p: 1, d: r.d, C: KR.PhiA(asm, r.tau2, r.cov) }], grid].map((m) => RK.probabilities(m, z, true).map((x) => (x[0] * N + 0.25) / (N + 1)));   // 0.25: no log of 0
    const t = th.indexOf(Math.min(...th)), l = P.map((p) => -Math.log(p[t]));
    P.forEach((p, i) => { const s = o.s[i], m = Math.max(...p); s[0] += l[i]; s[1] += p.reduce((q, x, j) => q + (x - (j === t)) ** 2, 0); if (m >= 0.9) { s[2]++; if (p.indexOf(m) === t) s[3]++; } });
    [0, 1].forEach((i) => { const e = l[2] - l[i]; o.d[i][0] += e; o.d[i][1] += e * e; }); o.n++;
  }
  out.push(o);
}
fs.writeFileSync(path.join(__dirname, `results-${seed}-${sd}.json`), JSON.stringify(out) + '\n');
