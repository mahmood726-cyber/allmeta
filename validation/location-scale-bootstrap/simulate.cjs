// See PROTOCOL.md. node simulate.cjs data out.csv [reps] | node simulate.cjs page data.csv out.csv | node simulate.cjs table page.csv metafor.csv permutest.csv
const fs = require('fs'), path = require('path'), [, , mode, a, b, c] = process.argv;
const read = f => { const [h, ...r] = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).map(l => l.split(',')); return r.map(x => Object.fromEntries(h.map((n, i) => [n.replace(/"/g, ''), x[i] === 'NA' ? NaN : Number(x[i])]))); };
const CELLS = [[10, 1, 0, 0], [20, 1, 0, 0], [40, 1, 0, 0], [10, 2, 0, 1.5], [20, 2, 0, 1.5], [40, 2, 0, 1.5], [10, 1, 1, 0], [20, 1, 1, 0], [40, 1, 1, 0]];
if (mode === 'data') {
  let st = 20261224;
  const U = () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const N = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U()), out = ['cell,rep,y,v,x,w'];
  CELLS.forEach(([k, , a1, a2], ci) => { for (let r = 1; r <= Number(b || 500); r++) for (let i = 0; i < k; i++) {
    const x = N(), w = 0.5 * x + Math.sqrt(0.75) * N(), v = 0.02 + 0.1 * U();
    out.push([ci + 1, r, 0.2 + Math.sqrt(v + Math.exp(-2.5 + a1 * x + a2 * w)) * N(), v, x, w].join());
  } });
  fs.writeFileSync(a, out.join('\n') + '\n');
} else if (mode === 'page') {
  const L = require(path.join(__dirname, './ls-boot.js')), sets = new Map();
  for (const r of read(a)) { const k = r.cell + ',' + r.rep; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(r); }
  fs.writeFileSync(b, 'cell,rep,p,lower,upper\n');
  let buf = '';
  for (const [k, d] of sets) {
    const [cell, rep] = k.split(',').map(Number), q = CELLS[cell - 1][1], y = d.map(r => r.y), v = d.map(r => r.v), X = d.map(() => [1]), Z = d.map(r => q === 1 ? [1, r.x] : [1, r.x, r.w]);
    const p = L.test(y, v, X, Z, 1, { B: 199, seed: rep }).p, ci = q === 1 ? L.interval(y, v, X, Z, 1, { B: 199, seed: rep + 1e6 }) : {};
    buf += [k, p, ci.lower === null ? -Infinity : ci.lower, ci.upper === null ? Infinity : ci.upper].map(x => x === undefined ? 'NA' : x).join() + '\n';
    if (rep % 50 === 0) { fs.appendFileSync(b, buf); buf = ''; }
  }
  fs.appendFileSync(b, buf);
} else {
  const key = r => r.cell + ',' + r.rep, P = read(a), M = new Map(read(b).map(r => [key(r), r])), Q = new Map(c ? read(c).map(r => [key(r), r]) : []);
  const rate = v => { const m = v.reduce((s, x) => s + x, 0) / v.length; return [+(100 * m).toFixed(1), +(100 * Math.sqrt(m * (1 - m) / v.length)).toFixed(2)]; };
  const cells = CELLS.map(([k, q, a1, a2], i) => {
    const R = P.filter(r => r.cell === i + 1), m = R.map(r => M.get(key(r))), rej = f => rate(m.map(x => x[f] <= 0.05 ? 1 : 0)), o = { cell: i + 1, k, moderators: q, a1, a2, n: R.length };
    o.reject = { page: rate(R.map(r => r.p <= 0.05 + 1e-12 ? 1 : 0)), z: rej('z'), t: rej('t'), lrt: rej('lrt') };
    o.metaforFailed = m.filter(x => !isFinite(x.z)).length;
    if (q === 1) {
      const ok = R.filter(r => isFinite(M.get(key(r)).lo));
      o.coverage = { page: rate(R.map(r => r.lower <= a1 && a1 <= r.upper ? 1 : 0)), wald: rate(ok.map(r => M.get(key(r)).lo <= a1 && a1 <= M.get(key(r)).hi ? 1 : 0)) };
      o.pageUnbounded = rate(R.map(r => isFinite(r.lower) && isFinite(r.upper) ? 0 : 1));
      const med = v => { v.sort((x, y) => x - y); return +v[v.length >> 1].toFixed(2); };
      o.medianWidth = { page: med(R.map(r => r.upper - r.lower)), wald: med(ok.map(r => M.get(key(r)).hi - M.get(key(r)).lo)) };
    }
    const s = R.filter(r => Q.has(key(r)) && isFinite(Q.get(key(r)).perm));
    if (s.length) o.permutest = { n: s.length, permutest: rate(s.map(r => Q.get(key(r)).perm <= 0.05 ? 1 : 0)), page: rate(s.map(r => r.p <= 0.05 + 1e-12 ? 1 : 0)) };
    return o;
  });
  console.log(JSON.stringify({ format: '[percent, MCSE]', cells }, null, 1));
}
