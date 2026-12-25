// Seeded corpus for the DTA optimiser benchmark: the 6 mada datasets + simulated few-study sparse/extreme datasets.
const fs = require('fs'), path = require('path'), vm = require('vm');
function rng(seed) { let a = seed >>> 0; return () => { a += 0x6D2B79F5; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function norm(r) { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function binom(r, n, p) { let c = 0; for (let i = 0; i < n; i++) if (r() < p) c++; return c; }
const expit = x => 1 / (1 + Math.exp(-x));
function sim(seed) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)];
  const k = 4 + Math.floor(r() * 7), muSe = pick([-0.5, 0.5, 1.5, 2.5, 3.5, 4.5]), muF = pick([-4.5, -3, -2, -1, -0.3]);
  const tSe = pick([0.05, 0.3, 0.7, 1.2, 1.8]), tF = pick([0.05, 0.3, 0.7, 1.2, 1.8]), rho = pick([-0.95, -0.6, 0, 0.6, 0.95]);
  const nD = pick([8, 20, 60, 200]), nH = pick([15, 50, 150, 500]), rows = [];
  for (let i = 0; i < k; i++) {
    const z1 = norm(r), z2 = norm(r), a = muSe + tSe * z1, b = muF + tF * (rho * z1 + Math.sqrt(1 - rho * rho) * z2);
    const d = Math.max(5, Math.round(nD * (0.5 + r()))), h = Math.max(5, Math.round(nH * (0.5 + r())));
    const tp = binom(r, d, expit(a)), fp = binom(r, h, expit(b)); rows.push([tp, fp, d - tp, h - fp]);
  }
  return { id: 'sim' + seed, k, rows, truth: { muSe, muF, tSe, tF, rho, nD, nH } };
}
function build(nSim) {
  const ctx = { window: {} }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../dta-sroc/example-datasets.js'), 'utf8'), ctx);
  const out = [];
  for (const [name, ex] of Object.entries(ctx.window.DTA_EXAMPLES)) {
    const rows = ex.data.split('\n').map(l => l.split(',').slice(1, 5).map(Number)); // label, TP, FP, FN, TN
    out.push({ id: name, k: rows.length, rows: rows.map(r => [r[0], r[1], r[2], r[3]]), real: true });
  }
  for (let s = 1; s <= nSim; s++) out.push(sim(1000 + s));
  return out;
}
module.exports = { build };
if (require.main === module) { const c = build(+process.argv[2] || 200); fs.writeFileSync(path.join(__dirname, 'corpus.json'), JSON.stringify(c)); console.log(c.length, 'datasets'); }
