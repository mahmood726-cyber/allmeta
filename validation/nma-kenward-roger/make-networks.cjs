// node make-networks.cjs   networks.json: Senn2013 as the page's example loads it, and four simulated networks, with the page's intervals
globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js');
const KR = require('../../nma/small-sample-panel.js'), fs = require('fs');
let a = 2024; const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U()), T = 'ABCD', out = [];
const old = JSON.parse(fs.readFileSync(process.argv[2] || './networks.json')); const senn = (Array.isArray(old) ? old.find((x) => x.name === 'Senn2013').rows : old.Senn2013).map(({ study, t1, t2, est, se }) => ({ study, t1, t2, est, se }));
out.push({ name: 'Senn2013', rows: senn });
for (const [k, multi] of [[6, 0], [6, 1], [10, 1], [20, 1]]) {
  const rows = [], join = [[0, 1], [1, 2], [2, 3], [0, 3], [0, 2], [1, 3]];
  for (let s = 0; s < k; s++) { const set = multi && s % 3 === 0 ? [[0, 1, 2], [1, 2, 3], [0, 2, 3]][(s / 3) % 3] : join[s % 6], v = 0.02 + 0.15 * U(), y = set.map((t) => -0.2 * t + (Math.sqrt(0.08) + Math.sqrt(v)) * Z());
    for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) rows.push({ study: 's' + (s + 1), t1: T[set[i]], t2: T[set[j]], est: y[j] - y[i], se: Math.sqrt(2 * v) }); }
  out.push({ name: `${k} trials, ${multi ? 'some 3-arm' : '2-arm'}`, rows });
}
for (const o of out) { const r = KR.analyse(o.rows); o.treatments = r.treatments; o.tau2 = r.tau2; o.page = r.contrasts.map((c) => [c.est, c.seKR, c.df, c.lower, c.upper]); }
fs.writeFileSync('networks.json', JSON.stringify(out, null, 1));
