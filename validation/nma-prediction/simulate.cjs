// node simulate.cjs reps seed k     PROTOCOL.md; page engine and panel module, grid step 0.1 for speed (limits within 0.4% of the width)
globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js');
const E = globalThis.AlmNmaMultiarm, P = require('../../nma/prediction-panel.js'), fs = require('fs');
const reps = +process.argv[2], seed = +process.argv[3], k = +process.argv[4]; let a = seed * 7919 + k * 104729 >>> 0;
const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U()), T = 'ABCD', th = [0, -0.2, -0.4, -0.5];
const arm = () => { for (;;) { const z = Z(), v = 0.125 * z * z; if (v > 0.0045 && v < 0.3) return v; } }, cdf = (z) => E._dist.pnormUpper(-z);
function network(tau2, multi) {
  for (;;) {
    const rows = [], par = [0, 1, 2, 3], find = (x) => (par[x] === x ? x : find(par[x])); let n = 0;
    for (let s = 0; s < k; s++) {
      const m = multi && s % 3 === 0 ? 3 : 2, set = [0, 1, 2, 3].sort(() => U() - 0.5).slice(0, m).sort(), v = arm();
      const y = set.map((t) => th[t] + Math.sqrt(tau2 / 2) * Z() + Math.sqrt(v) * Z()); n += m - 1;
      for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { rows.push({ study: 's' + s, t1: T[set[i]], t2: T[set[j]], est: y[j] - y[i], se: Math.sqrt(2 * v) }); par[find(set[i])] = find(set[j]); }
    }
    if (n - 3 >= 2 && [1, 2, 3].every((x) => find(x) === find(0))) return rows;
  }
}
// Kenward-Roger prediction as in PINMA::KR: REML tau2, KR standard error, t quantile on the KR df (at least 3) minus 1. reference.R checks it.
let KR = null; try { KR = require('../../nma/small-sample-panel.js'); } catch (e) { KR = require(process.env.KR_PANEL); }
const M = ['netmeta DL (default)', 'netmeta REML', 'Kenward-Roger (PINMA)', 'tau2 averaged (page)'], res = [];
for (const multi of [false, true]) for (const tau2 of [0.02, 0.05, 0.2]) {
  const S = M.map(() => ({ c: 0, c2: 0, w: 0 })), D = M.map(() => 0); let refused = 0;
  for (let n = 0; n < reps; n++) {
    const rows = network(tau2, multi); let p, r; try { p = P.analyse(rows, { ref: 'A', step: 0.1 }); r = KR.analyse(rows, { ref: 'A' }); } catch (e) { refused++; n--; if (refused > reps) throw e; continue; }
    const cov = M.map(() => 0), tq = E._dist.qtUpper(0.025, p.df), sd = Math.sqrt(tau2);
    p.contrasts.forEach((c, i) => {
      const x = r.contrasts[i], tru = th[T.indexOf(c.to)] - th[T.indexOf(c.from)]; if (x.to !== c.to || x.from !== c.from) throw new Error('order');
      const h1 = tq * Math.sqrt(x.se ** 2 + r.tau2), h2 = E._dist.qtUpper(0.025, x.df - 1) * Math.sqrt(x.seKR ** 2 + r.tau2);   // df - 1 as in PINMA::KR
      [[c.plainLower, c.plainUpper], [x.est - h1, x.est + h1], [x.est - h2, x.est + h2], [c.lower, c.upper]].forEach(([l, u], q) => { cov[q] += (cdf((u - tru) / sd) - cdf((l - tru) / sd)) / 6; S[q].w += (u - l) / 6; });
    });
    cov.forEach((x, q) => { S[q].c += x; S[q].c2 += x * x; D[q] += (cov[3] - x) ** 2; });
  }
  const row = { k, arms: multi ? 'one third 3-arm' : '2-arm', tau2, reps, refused, methods: {} };
  M.forEach((m, q) => { const c = S[q].c / reps, d = (S[3].c - S[q].c) / reps; row.methods[m] = { coverage: +c.toFixed(5), mcse: +Math.sqrt((S[q].c2 / reps - c * c) / reps).toFixed(5), mcseDifference: +Math.sqrt(Math.max(0, D[q] / reps - d * d) / reps).toFixed(5), width: +(S[q].w / reps).toFixed(4) }; });
  res.push(row); console.log(k, row.arms, tau2, 'refused', refused, M.map((m) => (100 * row.methods[m].coverage).toFixed(1) + '/' + row.methods[m].width.toFixed(2)).join('  '));
}
fs.writeFileSync(`${__dirname}/results-${seed}-${k}.json`, JSON.stringify(res, null, 1));
