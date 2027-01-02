// Simulation of PREREG.md sections 1 (Monte Carlo), 2 and 3. node simulate.cjs > simulation.json
'use strict';
const H = require('../../p-curve/hmp.js');
function rng(seed) { let a = seed >>> 0; const m = () => { a = (a + 0x9e3779b9) >>> 0; let t = a ^ (a >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ (t >>> 15)) >>> 0; };
  let s0 = m(), s1 = m(), s2 = m(), s3 = m(); const rot = (x, k) => (x << k) | (x >>> (32 - k));
  const next = () => { const r = Math.imul(rot(Math.imul(s1, 5), 7), 9) >>> 0, t = s1 << 9; s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3; s2 ^= t; s3 = rot(s3, 11); return r; };
  const u = () => ((next() >>> 5) * 67108864 + (next() >>> 6) + 0.5) / 9007199254740992;
  let spare = null; const z = () => { if (spare !== null) { const v = spare; spare = null; return v; } const r = Math.sqrt(-2 * Math.log(u())), t = 2 * Math.PI * u(); spare = r * Math.sin(t); return r * Math.cos(t); };
  return { u, z }; }
// upper normal tail: Hart's rational approximation as given by West 2005 (double precision)
function tail(x) { const a = Math.abs(x); if (a > 37) return x > 0 ? 0 : 1; const e = Math.exp(-a * a / 2); let c;
  if (a < 7.07106781186547) c = e * ((((((3.52624965998911e-2 * a + 0.700383064443688) * a + 6.37396220353165) * a + 33.912866078383) * a + 112.079291497871) * a + 221.213596169931) * a + 220.206867912376)
    / (((((((8.83883476483184e-2 * a + 1.75566716318264) * a + 16.064177579207) * a + 86.7807322029461) * a + 296.564248779674) * a + 637.333633378831) * a + 793.826512519948) * a + 440.413735824752);
  else c = e / (a + 1 / (a + 2 / (a + 3 / (a + 4 / (a + 0.65))))) / 2.506628274631; return x > 0 ? c : 1 - c; }
const eq = (k) => Array(k).fill(1 / k), out = { seed: 20261226, montecarlo: [], size: [], power: [] };
let scen = 0;
for (const k of [2, 5, 10, 20]) {
  const g = rng(out.seed + ++scen), n = 1e7, hs = [0.01, 0.05, 0.2, 0.5], c = hs.map(() => 0);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += 1 / g.u(); const h = k / s; hs.forEach((v, m) => { if (h <= v) c[m]++; }); }
  hs.forEach((h, m) => { const p = H.exactTail(h, eq(k)).p, l = H.landauTail(h, k).p, f = c[m] / n; out.montecarlo.push({ k, h, simulated: f, exact: p, landau: l, z: (f - p) / Math.sqrt(p * (1 - p) / n) }); });
}
const RULES = ['exact', 'landau', 'direct', 'anyDependence', 'cauchy', 'fisher', 'bonferroni'];
function run(k, rho, mean, alphas, n, sided) {
  const g = rng(out.seed + ++scen), a = Math.sqrt(rho), b = Math.sqrt(1 - rho), w = eq(k);
  const th = alphas.map((al) => ({ al, ex: H.exactThreshold(al, w), la: H.landauThreshold(al, k), an: al / H.arbitraryFactor(k), ca: 1 / Math.tan(Math.PI * al), fi: fisherCrit(k, al) }));
  const c = alphas.map(() => RULES.map(() => 0)), d = alphas.map(() => RULES.map(() => 0));   // d: discordant with "exact"
  for (let i = 0; i < n; i++) {
    const f = a * g.z(); let s = 0, t = 0, l = 0, m = 1;
    for (let j = 0; j < k; j++) { const z = mean(j) + f + b * g.z(), p = Math.max(1e-300, sided === 2 ? 2 * tail(Math.abs(z)) : tail(z)); s += 1 / p; t += 1 / Math.tan(Math.PI * Math.min(p, 1 - 1e-16)); l -= Math.log(p); if (p < m) m = p; }
    const h = k / s; t /= k;
    th.forEach((q, x) => { const r = [h <= q.ex, h <= q.la, h <= q.al, h <= q.an, t >= q.ca, l >= q.fi, m * k <= q.al]; r.forEach((v, y) => { if (v) c[x][y]++; if (v !== r[0]) d[x][y]++; }); });
  }
  return alphas.map((al, x) => ({ k, rho, alpha: al, sided, n, rate: Object.fromEntries(RULES.map((r, y) => [r, c[x][y] / n])), seDiffFromExact: Object.fromEntries(RULES.map((r, y) => { const D = (c[x][y] - c[x][0]) / n; return [r, Math.sqrt(Math.max(0, d[x][y] / n - D * D) / n)]; })) }));
}
function fisherCrit(k, al) { let a = 0, b = 500; for (let i = 0; i < 100; i++) { const m = (a + b) / 2; if (H.fisher([Math.exp(-m)].concat(Array(k - 1).fill(1))) > al) a = m; else b = m; } return a; }
for (const sided of [2, 1]) for (const k of [5, 10, 20]) for (const rho of [0, 0.1, 0.3, 0.5, 0.7, 0.9]) out.size.push(...run(k, rho, () => 0, [0.05, 0.01], 4e5, sided));
const ALT = { sparse: () => (j) => (j === 0 ? 3 : 0), half: (k) => (j) => (j < Math.ceil(k / 2) ? 1.5 : 0), all: () => () => 1 };
for (const [name, f] of Object.entries(ALT)) for (const k of [5, 10, 20]) for (const rho of [0, 0.5]) out.power.push({ alternative: name, ...run(k, rho, f(k), [0.05], 2e5, 2)[0] });
console.log(JSON.stringify(out, null, 1));
