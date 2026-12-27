// node make-datasets.cjs > datasets.json   The page's numbers for the R check (reference.R): two published data sets, eight simulated.
const path = require('path'), W = path.join(__dirname, '../../');
require(W + 'shared/multivariate-ma.js'); require(W + 'shared/stats-qt.js');
const MV = globalThis.AlmMultivariate, T = require(W + 'multivariate-ma/translate.js');
const D = {
  berkey1998: { x: 0.5, rows: [[.47, .0075, -.32, .0077, .0030], [.20, .0057, -.60, .0008, .0009], [.40, .0021, -.12, .0014, .0007], [.26, .0029, -.31, .0015, .0009], [.56, .0148, -.39, .0304, .0072]] },
  hyp: { x: -12, rows: [[-6.66, .5184, -2.99, .0729, .78], [-14.17, 22.3729, -7.87, 2.0736, .45], [-12.88, 106.2961, -6.01, 3.1329, .59], [-8.71, .09, -5.11, .01, .77], [-8.70, .0196, -4.64, .0025, .66], [-10.60, .3364, -5.56, .0324, .49], [-11.36, .09, -3.98, .0729, .50], [-17.93, 33.8724, -6.54, 1.7161, .61], [-6.55, .1681, -2.08, .0121, .45], [-10.26, .04, -3.49, .0016, .51]].map(r => [r[0], r[1], r[2], r[3], r[4] * Math.sqrt(r[1] * r[3])]) }
};
let a = 77; const u = () => (a = (a * 48271) % 2147483647) / 2147483647, n = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
for (let s = 1; s <= 8; s++) {
  const k = [8, 12, 20, 30][s % 4], rho = [0.8, -0.7, 0.3, 0.6][s % 4], rw = s % 2 ? 0.4 : 0, rows = [];
  for (let i = 0; i < k; i++) { const z = n(), t2 = rho * z + Math.sqrt(1 - rho * rho) * n(), v1 = .1 + .4 * u(), v2 = .1 + .4 * u(), e = n();
    rows.push([.3 + z + Math.sqrt(v1) * e, -.2 + 1.5 * t2 + Math.sqrt(v2) * (rw * e + Math.sqrt(1 - rw * rw) * n()), v1, v2].map(q => +q.toFixed(4)).reduce((o, q, j) => { o[[0, 2, 1, 3][j]] = q; return o; }, [])); const r = rows[i]; r[4] = +(rw * Math.sqrt(r[1] * r[3])).toFixed(6); }
  D['sim' + s] = { x: s % 3 - 0.5, rows };
}
for (const q of Object.values(D)) {
  const rows = q.rows.map(r => ({ y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4] })), f = MV.fit(rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
  q.G = [f.G[0][0], f.G[0][1], f.G[1][1]]; q.page = T.compute(rows, f, { x: q.x, profile: true });
}
console.log(JSON.stringify(D, (k, v) => v === Infinity ? 'Inf' : v === -Infinity ? '-Inf' : v, 1));
