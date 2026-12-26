// Data sets for PROTOCOL.md. Usage: node generate.cjs out.csv [reps]
const fs = require('fs'), reps = Number(process.argv[3] || 500);
let st = 20261223;
function U() { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const pois = (l) => { let k = -1, p = 1; const L = Math.exp(-l); do { k++; p *= U(); } while (p > L); return k; };
const gamma25 = () => { let s = 0; for (let i = 0; i < 25; i++) s -= Math.log(1 - U()); return s; };
const out = ['cell,m,sd,slope,rep,study,y,v,x1,x2,x3'];
let cell = 0;
for (const m of [10, 20]) for (const sd of [0.1, 0.3]) for (const slope of [0, 0.5]) {
  cell++;
  for (let r = 1; r <= reps; r++) {
    const rows = [];
    let nx2 = 0;
    for (let j = 1; j <= m; j++) {
      const k = Math.min(1 + pois(4), 10), n = Math.min(20 + 2 * pois(15), 200), v = 4 / n, g = gamma25(), rho = g / (g + gamma25());
      const u = sd * Z(), common = Z(), x1 = j % 2, x3 = Z();
      for (let i = 0; i < k; i++) {
        const x2 = U() < 0.3 ? 1 : 0; nx2 += x2;
        rows.push([cell, m, sd, slope, r, j, 0.3 + slope * x1 + u + Math.sqrt(v) * (Math.sqrt(rho) * common + Math.sqrt(1 - rho) * Z()), v, x1, x2, x3]);
      }
    }
    if (nx2 < 2 || nx2 > rows.length - 2) { r--; continue; }
    for (const x of rows) out.push(x.join(','));
  }
}
fs.writeFileSync(process.argv[2], out.join('\n') + '\n');
