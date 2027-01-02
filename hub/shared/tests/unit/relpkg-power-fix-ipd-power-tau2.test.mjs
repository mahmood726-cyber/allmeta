// Neighbours of related-package register rows 113 and 115 (power with a wrong dependence on the number of studies k;
// a power curve that disagrees with the direct value). IPD-Meta-Pro, Power Calculator and Power & Sample Size panels:
//   calculatePower():        SE^2 = withinVar / k + tau2        (tau2 not divided by k: more studies never help)
//   calculateSampleSize():   k = withinVar / max(0.001, requiredVar - tau2)   (same; and a made-up floor of 0.001)
//   IPDPowerCalculator.calculateRequiredStudies(): its power curve uses sqrt(tau2 + withinVar / k) while the
//                            "achieved power" beside it uses (withinVar + tau2) / k.
// The variance of a random-effects pooled estimate of k equal studies is (withinVar + tau2) / k.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
function Phi(z) { if (z < -12) return 0; if (z > 12) return 1; const n = 20000, a = -12, h = (z - a) / n; let s = 0; const f = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f(a + i * h); return s * h / 3; }
// two-sided z test: both rejection regions
const twoSided = (z) => Phi(z - Z975) + Phi(-z - Z975);
const Z975 = 1.959963984540054, Z80 = 0.8416212335729143;
function load(file) {
  const src = readFileSync(join(root, file), 'utf8');
  const block = (start) => { const at = src.indexOf(start); assert.ok(at >= 0, start + ' in ' + file); let i = src.indexOf('{', src.indexOf(start.endsWith('{') ? start : ')', at)), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; } return src.slice(at, i + 1); };
  const els = {}, document = { getElementById: (id) => (els[id] = els[id] || { value: '', innerHTML: '' }) };
  const ctx = { Math, Number, Array, Object, console, parseFloat, parseInt, document, els }; vm.createContext(ctx);
  vm.runInContext(readFileSync(join(root, 'shared', 'upper-tail.js'), 'utf8'), ctx);
  vm.runInContext('this.MathUtils = { normCDF: (z) => 1 - AlmTail.pnormUpper(z), normQuantile: (p) => { let lo = -40, hi = 40; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (1 - AlmTail.pnormUpper(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; } };', ctx);
  vm.runInContext(block('function wholeNumberIn(id)') + '\n' + block('function calculatePower()') + '\n' + block('function calculateSampleSize()') + '\n' + block('const IPDPowerCalculator = {') + '; this.IPDPowerCalculator = IPDPowerCalculator;', ctx);
  return ctx;
}
const set = (ctx, o) => Object.keys(o).forEach((k) => { ctx.document.getElementById(k).value = String(o[k]); });
const shownPower = (ctx) => Number(/([\d.]+)%/.exec(ctx.els.powerResult.innerHTML)[1]) / 100;
const shownStudies = (ctx) => Number(/stat-value"[^>]*>(\d+)</.exec(ctx.els.sampleSizeResult.innerHTML)[1]);

for (const file of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_20_virtual-scroller.js']) {
  test(`${file} Power Calculator: default inputs (effect -0.5, 10 studies of 200, tau2 0.1): 99.5%, not 34.7%`, () => {
    const ctx = load(file); set(ctx, { pwrEffect: -0.5, pwrStudies: 10, pwrN: 200, pwrTau2: 0.1, pwrAlpha: 0.05, pwrTest: 'two-sided' });
    vm.runInContext('calculatePower()', ctx);
    // SE = sqrt((4 / 200 + 0.1) / 10) = 0.1095, z = 4.564, power = Phi(4.564 - 1.960) = 0.9954
    const want = twoSided(0.5 / Math.sqrt((4 / 200 + 0.1) / 10));
    assert.ok(Math.abs(want - 0.9954) < 0.0005); assert.ok(Math.abs(shownPower(ctx) - want) < 0.001, 'shown ' + shownPower(ctx));
  });
  test(`${file} Power Calculator: power rises towards 100% with the number of studies when tau2 > 0`, () => {
    const ctx = load(file); let prev = 0;
    for (const k of [2, 5, 10, 50, 200, 1000]) { set(ctx, { pwrEffect: 0.2, pwrStudies: k, pwrN: 200, pwrTau2: 0.1, pwrAlpha: 0.05, pwrTest: 'two-sided' }); vm.runInContext('calculatePower()', ctx);
      const p = shownPower(ctx), want = twoSided(0.2 / Math.sqrt((0.02 + 0.1) / k)); assert.ok(p >= prev); assert.ok(Math.abs(p - want) < 0.001, `k = ${k}: shown ${p}, by hand ${want}`); prev = p; }
    assert.ok(prev > 0.99);
    // no heterogeneity: unchanged, SE = sqrt(4 / (n k))
    set(ctx, { pwrEffect: 0.2, pwrStudies: 10, pwrN: 200, pwrTau2: 0 }); vm.runInContext('calculatePower()', ctx);
    assert.ok(Math.abs(shownPower(ctx) - twoSided(0.2 / Math.sqrt(0.002))) < 0.001);
  });
  test(`${file} required studies: effect -0.3, tau2 0.1, within-study variance 0.05, 80% power: 14 studies, not 50`, () => {
    const ctx = load(file); set(ctx, { ssDesiredPower: 0.8, ssEffect: -0.3, ssTau2: 0.1, ssWithinVar: 0.05 });
    vm.runInContext('calculateSampleSize()', ctx);
    const want = Math.ceil((Z975 + Z80) ** 2 * (0.05 + 0.1) / 0.09);                // 13.08 -> 14
    assert.equal(want, 14); assert.equal(shownStudies(ctx), 14);
    set(ctx, { ssTau2: 0 }); vm.runInContext('calculateSampleSize()', ctx); assert.equal(shownStudies(ctx), Math.ceil((Z975 + Z80) ** 2 * 0.05 / 0.09));   // 5
  });
  test(`${file} IPDPowerCalculator: the power curve at the required number of studies equals the achieved power beside it`, () => {
    const ctx = load(file); ctx.opts = { effectSize: 0.3, tau2: 0.05, avgStudyN: 200, avgEvents: 50, outcomeType: 'survival', power: 0.8 };
    const r = vm.runInContext('IPDPowerCalculator.calculateRequiredStudies(opts)', ctx);
    // within-study variance 4 / 50 = 0.08; k = ceil(7.849 * 0.13 / 0.09) = 12; power = Phi(0.3 / sqrt(0.13 / 12) - 1.96) = 0.822
    assert.equal(r.requiredStudies, 12); assert.ok(Math.abs(r.achievedPower - Phi(0.3 / Math.sqrt(0.13 / 12) - Z975)) < 1e-4);
    const at = r.powerCurve.find((p) => p.k === 12);
    assert.ok(Math.abs(at.power - r.achievedPower) < 1e-9, `curve ${at.power} vs achieved ${r.achievedPower}`);
    assert.ok(r.powerCurve[r.powerCurve.length - 1].power > 0.95, 'the curve reaches high power with enough studies');
  });
}

// Second review (reviewer A), nit 1: with an effect of 0 the corrected formula gives k = Infinity, and the panel showed
// "Infinity Required Studies ... approximately Infinity studies" (main showed 50, from the floor of 0.001, also wrong).
for (const file of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_20_virtual-scroller.js']) {
  test(`${file} Calculate Required Studies: an effect of 0 gives a worded message, not "Infinity" or a number of studies`, () => {
    const ctx = load(file); set(ctx, { ssDesiredPower: 0.8, ssEffect: 0, ssTau2: 0.1, ssWithinVar: 0.05 });
    vm.runInContext('calculateSampleSize()', ctx);
    const html = ctx.els.sampleSizeResult.innerHTML;
    assert.doesNotMatch(html, /Infinity|NaN/); assert.doesNotMatch(html, /stat-value"[^>]*>\s*\d/, 'no number of studies');
    assert.match(html, /not possible with an effect of 0/i);
  });
  test(`${file} Calculate Required Studies: blank or impossible inputs are refused in words, not shown as NaN studies`, () => {
    for (const bad of [{ ssEffect: '' }, { ssWithinVar: '' }, { ssTau2: -1 }, { ssWithinVar: 0 }, { ssDesiredPower: 1 }, { ssDesiredPower: 0 }, { ssDesiredPower: '' }]) {
      const ctx = load(file); set(ctx, Object.assign({ ssDesiredPower: 0.8, ssEffect: -0.3, ssTau2: 0.1, ssWithinVar: 0.05 }, bad));
      vm.runInContext('calculateSampleSize()', ctx);
      const html = ctx.els.sampleSizeResult.innerHTML;
      assert.doesNotMatch(html, /Infinity|NaN/, JSON.stringify(bad)); assert.doesNotMatch(html, /stat-value"[^>]*>\s*\d/, JSON.stringify(bad)); assert.match(html, /Not computed/, JSON.stringify(bad));
    }
    // a valid input still gives its number (14, as in the test above)
    const ctx = load(file); set(ctx, { ssDesiredPower: 0.8, ssEffect: -0.3, ssTau2: 0.1, ssWithinVar: 0.05 }); vm.runInContext('calculateSampleSize()', ctx);
    assert.equal(shownStudies(ctx), 14);
  });
}
