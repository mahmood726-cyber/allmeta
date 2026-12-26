// See PROTOCOL.md. node simulate.cjs data out.csv [reps] | page data.csv out.csv | table page.csv packages.csv
const fs = require('fs'), B = require('./binary-null.js'), [, , mode, a, b] = process.argv, CELLS = [];
for (const [or, t2, bias] of [[1, 0, 0], [1, 0.1, 0], [0.3, 0, 0], [0.3, 0.1, 0], [0.7, 0.1, 1]]) for (const k of [10, 30]) CELLS.push({ or, tau2: t2, bias, k });
const read = f => { const [h, ...r] = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).map(l => l.split(',')); return r.map(x => Object.fromEntries(h.map((n, i) => [n, x[i] === 'NA' ? NaN : Number(x[i])]))); };
if (mode === 'data') {
  const u = B.rng(20261227), N = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()), out = ['cell,rep,a,n1,c,n2'];
  CELLS.forEach((c, ci) => { for (let r = 1; r <= Number(b || 500); r++) for (let i = 0; i < c.k;) {
    const n = Math.round(25 * Math.pow(16, u())), p0 = 0.05 + 0.35 * u(), th = Math.log(c.or) + Math.sqrt(c.tau2) * N();
    const x = B.rbinom(n, 1 / (1 + (1 - p0) / p0 * Math.exp(-th)), u), y = B.rbinom(n, p0, u), e = B.effect(x, n, y, n);
    if (!e || (c.bias && !(e[0] / e[1] < -1.959963984540054) && u() > 0.15)) continue;
    out.push([ci + 1, r, x, n, y, n].join()); i++;
  } });
  fs.writeFileSync(a, out.join('\n') + '\n');
} else if (mode === 'page') {
  const sets = new Map(), out = ['cell,rep,t,p,nullMean'];
  for (const r of read(a)) { const k = r.cell + ',' + r.rep; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(r); }
  for (const [k, d] of sets) { const r = B.test(d, { draws: 499, seed: 1 }); out.push([k, r.t, r.p, r.nullMean].join()); }
  fs.writeFileSync(b, out.join('\n') + '\n');
} else {
  const R = new Map(read(b).map(r => [r.cell + ',' + r.rep, r])), P = read(a), names = ['lm', 'reml', 'harbord', 'peters'];
  const rate = v => { const m = v.reduce((s, x) => s + x, 0) / v.length; return [+(100 * m).toFixed(1), +(100 * Math.sqrt(m * (1 - m) / v.length)).toFixed(2)]; }, rej = p => (p <= 0.05 + 1e-12 ? 1 : 0);
  let maxT = 0;
  const cells = CELLS.map((c, i) => {
    const Q = P.filter(p => p.cell === i + 1).map(p => ({ p, r: R.get(p.cell + ',' + p.rep) }));
    for (const q of Q) maxT = Math.max(maxT, Math.abs(q.r.t - q.p.t));
    const alt = Q.filter(q => isFinite(q.r.altmeta)), o = { cell: i + 1, ...c, n: Q.length, reject: { page: rate(Q.map(q => rej(q.p.p))) } };
    for (const n of names) { const V = Q.filter(q => isFinite(q.r[n])); o.reject[n] = rate(V.map(q => rej(q.r[n]))); if (V.length < Q.length) o[n + 'Missing'] = Q.length - V.length; }
    o.altmeta = { n: alt.length, altmeta: rate(alt.map(q => rej(q.r.altmeta))), page: rate(alt.map(q => rej(q.p.p))) };
    o.meanNullT = +(Q.reduce((s, q) => s + q.p.nullMean, 0) / Q.length).toFixed(2);
    return o;
  });
  console.log(JSON.stringify({ format: '[percent, MCSE]', maxDiffEggerTvsMetafor: maxT, cells }, null, 1));
}
