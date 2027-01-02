// Drives shared/sequential-ma.js and the tsa page's __almTsaCompute over the pre-declared sets. Usage: node run-page.cjs <out.json>
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const P = JSON.parse(fs.readFileSync(path.join(__dirname, 'prereg.json'), 'utf8'));
const SM = require('../../../shared/sequential-ma.js');
function mulberry32(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const norm = r => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
// tsa page loader (same approach as tsa/tests/test_tsa_engine.py)
const pageFile = path.join(__dirname, '../../index.html'), html = fs.readFileSync(pageFile, 'utf8');
const el = () => ({ value: '', innerHTML: '', style: {}, classList: { add() {}, remove() {} }, addEventListener() {}, appendChild() {}, removeChild() {}, setAttribute() {}, querySelector() { return null; } });
const ctx = { document: { readyState: 'complete', getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], addEventListener() {}, createElement: () => el(), body: el() },
  console, Math, JSON, localStorage: { getItem() { return null; }, setItem() {} }, setTimeout() {} };
ctx.window = ctx; vm.createContext(ctx);
for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  const src = (m[1].match(/src="([^"]+)"/) || [])[1];
  if (src) { if (src.endsWith('sequential-ma.js') || src.endsWith('ma-core.js')) vm.runInContext(fs.readFileSync(path.resolve(path.dirname(pageFile), src), 'utf8'), ctx); }
  else if (m[2].includes('__almTsaCompute')) vm.runInContext(m[2], ctx);
}
const out = { boundaries: [], cumulative: [] };
{ const B = P.boundaries, r = mulberry32(B.seed);
  for (let i = 0; i < B.sets; i++) {
    const K = 2 + Math.floor(r() * 7); let t = []; for (let k = 0; k < K - 1; k++) t.push(0.05 + 0.9 * r()); t.sort((a, b) => a - b);
    t = t.map(x => Math.round(x * 1000) / 1000); for (let k = 1; k < K - 1; k++) if (t[k] <= t[k - 1]) t[k] = Math.round((t[k - 1] + 0.001) * 1000) / 1000; t.push(1);
    const alpha = B.alphas[i % 3], sided = B.sided[Math.floor(i / 3) % 2], family = B.families[Math.floor(i / 6) % 2];
    const c = { id: `bnd-${i + 1}`, t, alpha, sided, family };
    try { const o = SM.computeBoundary(t.map(x => ({ t: x, z: 0 })), { alpha, sided, family, spendingConvention: 'total' }); c.page = o.looks.map(l => l.alpha_boundary);
      c.page_perside = SM.computeBoundary(t.map(x => ({ t: x, z: 0 })), { alpha, sided, family, spendingConvention: 'per-side' }).looks.map(l => l.alpha_boundary); }
    catch (e) { c.error = String(e.message); }
    out.boundaries.push(c);
  } }
{ const C = P.cumulative, r = mulberry32(C.seed);
  for (let i = 0; i < C.datasets; i++) {
    const n = 3 + Math.floor(r() * 8), studies = []; for (let k = 0; k < n; k++) { studies.push({ label: 'S' + (k + 1), est: Math.round((0.2 + 0.3 * norm(r)) * 1e4) / 1e4, se: Math.round((0.1 + 0.4 * r()) * 1e4) / 1e4 }); }
    const c = { id: `cum-${i + 1}`, studies, alpha: 0.05, power: 0.9, delta: 0.2, D: 1.3, page: {} };
    try { for (const model of ['FE', 'DL']) c.page[model] = JSON.parse(JSON.stringify(ctx.__almTsaCompute({ alpha: c.alpha, power: c.power, delta: c.delta, D: c.D, studies, tGrid: [], model }))); }
    catch (e) { c.error = String(e.message); }
    out.cumulative.push(c);
  } }
fs.writeFileSync(process.argv[2], JSON.stringify(out));
console.log('boundary sets', out.boundaries.length, 'cumulative', out.cumulative.length, 'errors', out.boundaries.filter(x => x.error).length + '/' + out.cumulative.filter(x => x.error).length);
