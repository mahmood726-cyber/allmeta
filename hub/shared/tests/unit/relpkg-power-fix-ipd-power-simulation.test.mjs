// IPD-Meta-Pro, Power Calculator dialog, "Power Simulation" (runPowerSimulation). Noted in PR #1647 and confirmed by the
// second review. The simulation draws each study's true effect with a between-study variance tau2 = 0.1 (built in) and
// a within-study SE of about 0.15, but then tests the pooled estimate with the FIXED-effect standard error
// sqrt(1 / sum(1 / se^2)), which leaves tau2 out. With a true effect of 0 the pooled estimate has variance of about
// (0.1 + 0.0225) / k while the test assumes 0.0225 / k, so it is called significant with probability
//     2 * (1 - Phi(1.96 * 0.15 / sqrt(0.1225))) = 2 * (1 - Phi(0.84)) = 0.40
// whatever the number of studies: the "Simulated Power" for no effect at all was about 40%, where it must be about 5%.
// Expected after the fix: the simulated meta-analyses are pooled with a random-effects model (the model that
// generated them), so the share of significant results under no effect is near the level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
function Phi(z) { if (z < -12) return 0; if (z > 12) return 1; const n = 20000, a = -12, h = (z - a) / n; let s = 0; const f = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f(a + i * h); return s * h / 3; }
function load(file, seed) {
  const src = readFileSync(join(root, file), 'utf8');
  const fn = (name) => { const at = src.indexOf('function ' + name + '('); assert.ok(at >= 0, name + ' in ' + file); let i = src.indexOf('{', src.indexOf(')', at)), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; } return src.slice(at, i + 1); };
  // seeded generator (mulberry32) in place of Math.random, so the test is repeatable
  let a = seed >>> 0; const rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const M = Object.create(Math); M.random = rnd;
  const els = {}, ctx = { Math: M, Number, Array, Object, console, parseFloat, parseInt, document: { getElementById: (id) => (els[id] = els[id] || { value: '', innerHTML: '' }) }, getConfZ: () => 1.959963984540054 };
  vm.createContext(ctx); vm.runInContext(fn('runPowerSimulation') + '\n' + fn('randomNormal'), ctx);
  return (nSim, effect, k) => { els.simN = { value: String(nSim) }; els.simEffect = { value: String(effect) }; els.simK = { value: String(k) }; vm.runInContext('runPowerSimulation()', ctx);
    const h = els.simulationResult.innerHTML; return { html: h, power: Number(/([\d.]+)%/.exec(h)[1]) / 100 }; };
}
for (const file of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_20_virtual-scroller.js']) {
  test(`${file}: true effect 0: the share called significant is near 5%, not 40%`, () => {
    assert.ok(Math.abs(2 * (1 - Phi(1.959964 * 0.15 / Math.sqrt(0.1225))) - 0.40) < 0.005);          // what the fixed-effect test gives
    // DerSimonian-Laird with a normal test is known to run somewhat above the level with few studies; 3% to 12% allows for that
    const p8 = load(file, 11)(10000, 0, 8).power; assert.ok(p8 > 0.03 && p8 < 0.12, '8 studies: ' + p8);
    const p40 = load(file, 12)(10000, 0, 40).power; assert.ok(p40 > 0.03 && p40 < 0.08, '40 studies: ' + p40);
  });
  test(`${file}: true effect -0.4, 8 studies: power near the random-effects z test (90%), not near 100%`, () => {
    // typical within-study variance: se uniform on 0.12 .. 0.18, 1 / E[1 / se^2] = 0.06 / (1 / 0.12 - 1 / 0.18) = 0.0216
    const vbar = 0.06 / (1 / 0.12 - 1 / 0.18), want = Phi(0.4 / Math.sqrt((0.1 + vbar) / 8) - 1.959964);
    assert.ok(Math.abs(want - 0.900) < 0.002, String(want));
    const p = load(file, 13)(10000, -0.4, 8).power; assert.ok(Math.abs(p - want) < 0.06, 'simulated ' + p + ', by hand ' + want);
  });
  test(`${file}: the card states the built-in heterogeneity and the model used`, () => {
    const h = load(file, 14)(1000, -0.4, 8).html;
    assert.match(h, /random-effects/i); assert.match(h, /τ² = 0\.1/); assert.match(h, /0\.15/);
  });
}
