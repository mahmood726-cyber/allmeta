// See PROTOCOL.md. node simulate.cjs data out.csv [reps] | page data.csv out.csv | table page.csv packages.csv
const fs = require('fs'), [, , mode, a, b] = process.argv, CELLS = [];
for (const m of [30, 60]) for (const tau of [0.15, 0.35]) for (const lam of [1, 0.2]) CELLS.push([m, tau, lam]);
const read = f => { const [h, ...r] = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).map(l => l.split(',')); return r.map(x => Object.fromEntries(h.map((n, i) => [n, x[i] === 'NA' ? NaN : Number(x[i])]))); };
if (mode === 'data') {
  let st = 20261226;
  const U = () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const N = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
  const P3 = () => { let k = -1, p = 1; do { k++; p *= U(); } while (p > Math.exp(-3)); return k; }, out = ['cell,rep,study,y,v'];
  CELLS.forEach(([m, tau, lam], ci) => { for (let r = 1; r <= Number(b || 300); r++) {
    const rows = []; let sig = 0;
    for (let j = 1; j <= m;) {
      const k = 1 + P3(), v = 4 / (40 + 160 * U()), u = tau * N(), z = N(), keep = [];
      for (let i = 0; i < k; i++) {
        const y = 0.2 + u + 0.1 * N() + Math.sqrt(v) * (Math.sqrt(0.8) * z + Math.sqrt(0.2) * N()), s = y > 1.959963984540054 * Math.sqrt(v);
        if (s || U() < lam) { keep.push([ci + 1, r, j, y, v].join()); if (s) sig++; }
      }
      if (keep.length) { rows.push(...keep); j++; }
    }
    if (sig === 0 || sig === rows.length) { r--; continue; }
    out.push(...rows);
  } });
  fs.writeFileSync(a, out.join('\n') + '\n');
} else if (mode === 'page') {
  const C = require('../../pubbias-tests/clustered-selection.js'), sets = new Map();
  for (const r of read(a)) { const k = r.cell + ',' + r.rep; if (!sets.has(k)) sets.set(k, []); sets.get(k).push({ cluster: r.study, yi: r.y, vi: r.v }); }
  fs.writeFileSync(b, 'cell,rep,mean,tau2,lambda,se,bl,bu,failed\n');
  for (const [k, d] of sets) {
    let line = [k, 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA'];
    try { const f = C.bootstrap(d, { draws: 399, seed: 1 }); line = [k, f.mean, f.tau2, f.lambda, f.se[0], ...f.bootstrap.mean, f.bootstrap.failed]; } catch (e) { /* counted as a failure */ }
    fs.appendFileSync(b, line.join() + '\n');
  }
} else {
  const P = read(a), R = new Map(read(b).map(r => [r.cell + ',' + r.rep, r])), z = 1.959963984540054;
  const iv = (p, r) => ({ bootstrap: [p.bl, p.bu], robust: [p.mean - z * p.se, p.mean + z * p.se], metafor: [r.mfl, r.mfu], weightr: [r.wtl, r.wtu], metaselection: [r.msl, r.msu] });
  const names = ['bootstrap', 'robust', 'metafor', 'weightr', 'metaselection'], obs = [];
  let maxEst = 0, maxSe = 0; const boot = [];
  for (const p of P) {
    const r = R.get(p.cell + ',' + p.rep), I = iv(p, r), o = { cell: p.cell, cov: {}, wid: {} };
    for (const n of names) if (I[n].every(isFinite)) { o.cov[n] = I[n][0] <= 0.2 && 0.2 <= I[n][1] ? 1 : 0; o.wid[n] = I[n][1] - I[n][0]; }
    if (isFinite(r.ms) && isFinite(p.mean)) { maxEst = Math.max(maxEst, Math.abs(r.ms - p.mean)); maxSe = Math.max(maxSe, Math.abs(r.msse / p.se - 1)); }
    if (isFinite(r.msbl)) boot.push({ cell: p.cell, rep: p.rep, page: [p.bl, p.bu].map(x => +x.toFixed(3)), metaselection: [r.msbl, r.msbu].map(x => +x.toFixed(3)) });
    obs.push(o);
  }
  const ms = v => { const m = v.reduce((s, x) => s + x, 0) / v.length; return [+(100 * m).toFixed(1), +(100 * Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0)) / v.length).toFixed(2)]; };
  const med = v => { v.sort((x, y) => x - y); return +v[v.length >> 1].toFixed(3); };
  const sum = O => ({ n: O.length, coverage: Object.fromEntries(names.map(n => [n, ms(O.filter(o => n in o.cov).map(o => o.cov[n]))])),
    bootstrapMinus: Object.fromEntries(names.slice(1).map(n => [n, ms(O.filter(o => n in o.cov && 'bootstrap' in o.cov).map(o => o.cov.bootstrap - o.cov[n]))])),
    medianWidth: Object.fromEntries(names.map(n => [n, med(O.filter(o => n in o.wid).map(o => o.wid[n]))])), failed: Object.fromEntries(names.map(n => [n, O.filter(o => !(n in o.cov)).length])) });
  console.log(JSON.stringify({ format: '[percent, MCSE]', againstMetaselection: { maxAbsDiffMean: maxEst, maxRelDiffSe: maxSe, bootstrapIntervals: boot }, all: sum(obs), cells: CELLS.map(([m, tau, lambda], i) => ({ m, tau, lambda, ...sum(obs.filter(o => o.cell === i + 1)) })) }, null, 1));
}
