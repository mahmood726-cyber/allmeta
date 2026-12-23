// node simulate.cjs [reps] [seed] [k]   coverage of 95% network intervals with the page's own engine and panel module.
// 4 treatments, k trials, a third of them with three arms in the "3-arm" designs, normal effects, true effects 0, -0.2, -0.4, -0.5.
// Methods: netmeta default (DL, normal), netmeta REML with t-dist, Kenward-Roger (page). Fixed before looking: scenarios, methods,
// 4,000 networks per scenario (seeds 1 and 2), measure = coverage averaged over the 6 comparisons and its distance from 95%.
globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js');
const E = globalThis.AlmNmaMultiarm, KR = require('../../nma/small-sample-panel.js'), fs = require('fs');
const reps = +process.argv[2] || 2000, seed = +process.argv[3] || 1, KS = process.argv[4] ? [+process.argv[4]] : [6, 10, 20];
let a = seed * 7919 + (KS.length === 1 ? KS[0] : 0) >>> 0;
const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U()), T = 'ABCD', th = [0, -0.2, -0.4, -0.5];
const arm = () => { for (;;) { const z = Z(), v = 0.125 * z * z; if (v > 0.0045 && v < 0.3) return v; } };   // sampling variance of one arm
function network(k, tau2, multi) {
  for (;;) {
    const rows = [], par = [0, 1, 2, 3], find = (x) => (par[x] === x ? x : find(par[x]));
    for (let s = 0; s < k; s++) {
      const m = multi && s % 3 === 0 ? 3 : 2, set = [0, 1, 2, 3].sort(() => U() - 0.5).slice(0, m).sort(), v0 = arm();
      // arm level: independent errors, and random effects with variance tau2/2 per arm, so tau2 per comparison and covariance tau2/2
      const y = set.map((t) => th[t] + Math.sqrt(tau2 / 2) * Z() + Math.sqrt(v0) * Z());
      for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { rows.push({ study: 's' + s, t1: T[set[i]], t2: T[set[j]], est: y[j] - y[i], se: Math.sqrt(2 * v0) }); par[find(set[i])] = find(set[j]); }
    }
    if ([1, 2, 3].every((x) => find(x) === find(0))) return rows;
  }
}
const M = ['netmeta DL normal (default)', 'netmeta REML t-dist', 'Kenward-Roger'], res = [];
for (const k of KS) for (const multi of [false, true]) for (const tau2 of [0, 0.05, 0.2]) {
  const S = M.map(() => ({ c: 0, c2: 0, w: 0 })); let refused = 0, n = 0;
  while (n < reps) {
    const rows = network(k, tau2, multi); let r, d;
    try { r = KR.analyse(rows, { ref: 'A' }); d = E.fit(rows, { model: 're', method: 'DL', ref: 'A' }); if (!d.ok) throw 0; } catch (e) { if (++refused > reps) throw e; continue; }
    n++; const cov = [0, 0, 0], id = (t) => d.nonref.indexOf(t);
    for (const c of r.contrasts) {
      const tru = th[T.indexOf(c.to)] - th[T.indexOf(c.from)], i = id(c.from), j = id(c.to);
      const est = d.d[j] - (i < 0 ? 0 : d.d[i]), h = 1.959963984540054 * Math.sqrt(d.cov[j][j] + (i < 0 ? 0 : d.cov[i][i] - 2 * d.cov[i][j]));
      [[est - h, est + h], [c.tLower, c.tUpper], [c.lower, c.upper]].forEach(([lo, hi], q) => { if (lo <= tru && tru <= hi) cov[q] += 1 / 6; S[q].w += (hi - lo) / 6; });
    }
    cov.forEach((x, q) => { S[q].c += x; S[q].c2 += x * x; });
  }
  const row = { k, arms: multi ? 'one third 3-arm' : '2-arm', tau2, refused, methods: Object.fromEntries(M.map((m, q) => { const c = S[q].c / reps; return [m, { coverage: +c.toFixed(5), mcse: +Math.sqrt((S[q].c2 / reps - c * c) / reps).toFixed(5), width: +(S[q].w / reps).toFixed(4) }]; })) };
  res.push(row); console.log(k, row.arms, tau2, 'refused', refused, M.map((m) => (100 * row.methods[m].coverage).toFixed(1) + '/' + row.methods[m].width.toFixed(2)).join('  '));
}
fs.writeFileSync(`${__dirname}/results-${seed}-${KS.join('_')}.json`, JSON.stringify({ reps, seed, res }, null, 1));
