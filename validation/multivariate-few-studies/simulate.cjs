// See PROTOCOL.md. node simulate.cjs data out.csv [reps] | node simulate.cjs table data.csv packages.csv
const fs = require('fs'), [, , mode, a, b] = process.argv;
const CELLS = []; for (const k of [3, 5, 8, 15]) for (const t2 of [0.024, 0.168]) CELLS.push([k, t2]);
if (mode === 'data') {
  let st = 20261225;
  const U = () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const N = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
  const V = () => { for (;;) { const z = N(), v = 0.25 * z * z; if (v > 0.009 && v < 0.6) return v; } };
  const pair = (s1, s2) => { const z = N(); return [s1 * z, s2 * (0.7 * z + Math.sqrt(0.51) * N())]; }, out = ['cell,rep,study,y1,y2,v1,v2,cov'];
  CELLS.forEach(([k, t2], ci) => { for (let r = 1; r <= Number(b || 500); r++) for (let i = 1; i <= k; i++) {
    const v1 = V(), v2 = V(), u = pair(Math.sqrt(t2), Math.sqrt(t2)), e = pair(Math.sqrt(v1), Math.sqrt(v2));
    out.push([ci + 1, r, i, u[0] + e[0], u[1] + e[1], v1, v2, 0.7 * Math.sqrt(v1 * v2)].join());
  } });
  fs.writeFileSync(a, out.join('\n') + '\n');
} else {
  require('../../shared/stats-qt.js'); require('../../shared/multivariate-ma.js');
  const M = globalThis.AlmMultivariate, J = require('./refined.js');
  const read = f => fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
  const sets = new Map(), R = new Map(read(b).map(r => [r[0] + ',' + r[1], r.slice(2).map(Number)]));
  for (const r of read(a)) { const k = r[0] + ',' + r[1], v = r.map(Number); if (!sets.has(k)) sets.set(k, []); sets.get(k).push({ y: [v[3], v[4]], v: [v[5], v[6]], cov: v[7] }); }
  const names = ['refined', 'study', 'mixmeta', 'metafor_z', 'metafor_t', 'metafor_contain'], obs = [], fails = { page: 0, mixmeta: 0, metafor: 0 };
  for (const [key, d] of sets) {
    const f = M.fit(d.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] }))), j = f && f.G ? J.compute(d, f, 95) : null, r = R.get(key), o = { cell: Number(key.split(',')[0]), cov: {}, wid: {} };
    if (!j || j.status !== 'ok') { fails.page++; continue; }
    const put = (n, L) => { if (!L.every(isFinite)) return; o.cov[n] = ((L[0] <= 0 && 0 <= L[1]) + (L[2] <= 0 && 0 <= L[3])) / 2; o.wid[n] = (L[1] - L[0] + L[3] - L[2]) / 2; };
    for (const n of ['refined', 'study']) put(n, j[n].means.flatMap(m => [m.lower, m.upper]));
    names.slice(2).forEach((n, i) => put(n, r.slice(4 * i, 4 * i + 4)));
    if (!('mixmeta' in o.cov)) fails.mixmeta++;
    if (!('metafor_z' in o.cov)) fails.metafor++;
    obs.push(o);
  }
  const ms = v => { const m = v.reduce((s, x) => s + x, 0) / v.length; return [+(100 * m).toFixed(1), +(100 * Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0)) / v.length).toFixed(2)]; };
  const med = v => { v.sort((x, y) => x - y); return +v[v.length >> 1].toFixed(3); };
  const sum = O => ({ n: O.length, coverage: Object.fromEntries(names.map(n => [n, ms(O.filter(o => n in o.cov).map(o => o.cov[n]))])),
    refinedMinus: Object.fromEntries(names.slice(1).map(n => [n, ms(O.filter(o => n in o.cov).map(o => o.cov.refined - o.cov[n]))])),
    medianWidth: Object.fromEntries(names.map(n => [n, med(O.filter(o => n in o.wid).map(o => o.wid[n]))])) });
  console.log(JSON.stringify({ format: '[percent, MCSE]', fails, all: sum(obs), cells: CELLS.map(([k, t2], i) => ({ k, tau2: t2, ...sum(obs.filter(o => o.cell === i + 1)) })) }, null, 1));
}
