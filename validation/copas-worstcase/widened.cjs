// Post hoc check (not in PROTOCOL.md): orbbound multiplied by one constant, against the corrected bound.
// Usage: node widened.cjs <csv folder from sim.R>
const fs = require('fs'), path = require('path'), W = require('../../copas/copas-worstcase.js');
const rows = [];
for (const f of fs.readdirSync(process.argv[2]).filter(f => f.endsWith('.csv')))
  for (const l of fs.readFileSync(path.join(process.argv[2], f), 'utf8').trim().split(/\r?\n/).slice(1)) {
    const v = l.split(',').map(x => x.replace(/"/g, '')); if (v[2] === 'NA') continue;
    const [, N, est, , tau2, full, cj] = v.map(Number); if (!cj) continue;
    rows.push({ g: f[0], bias: Math.abs(est - full), cj, c: W.bounds(v[7].split(' ').map(Number), v[8].split(' ').map(Number), tau2, 25 - N).corrected });
  }
const mean = a => a.reduce((s, x) => s + x, 0) / a.length, med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const k = med(rows.map(r => r.c / r.cj));
const out = { n: rows.length, factor: k };
for (const g of ['H', 'P', 'all']) {
  const s = rows.filter(r => g === 'all' || r.g === g), pct = f => +(100 * mean(s.map(r => f(r) ? 1 : 0))).toFixed(1);
  out[g] = { orbbound: pct(r => r.bias > r.cj), widened: pct(r => r.bias > k * r.cj), corrected: pct(r => r.bias > r.c) };
}
console.log(JSON.stringify(out, null, 1));
