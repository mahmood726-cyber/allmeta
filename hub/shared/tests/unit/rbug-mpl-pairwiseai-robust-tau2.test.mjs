// Lane mpl (metaplus 1.0-10 audit, 24 Dec 2026). metaplus's outlier-accommodating fits (t-distribution, mixture) depend on
// the units of the outcome (fixed start values, optimiser on raw parameters). Pairwiseai's outlier-robust tau2 is another
// estimator (DerSimonian-Laird after winsorising or trimming, closed form, no R counterpart). Pin: it does not depend on
// the units, on a constant added to the effects, or on the row order, on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../../../../Pairwiseai/app.js', import.meta.url), 'utf8');
function fnSource(name) {
  const i = src.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} not found`);
  let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(i, j + 1);
}
const ctx = vm.createContext({}); vm.runInContext(fnSource('robustTau2'), ctx);

// 13 heterogeneous effects (dat.bcg log RR, rounded) and one gross outlier
const yi = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.012, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173, 3.2];
const vi = [0.3256, 0.1946, 0.4154, 0.02, 0.0512, 0.0069, 0.223, 0.004, 0.0564, 0.073, 0.0124, 0.5325, 0.0714, 0.05];
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1e-12, Math.abs(b)), `${what}: ${a} vs ${b}`);

for (const method of ['winsorized', 'trimmed']) {
  test(`Pairwiseai robustTau2 (${method}): units, shift and row order`, () => {
    const a = ctx.robustTau2(yi, vi, method);
    assert.ok(a.tau2_standard > 0 && a.tau2_robust > 0 && a.tau2_robust < a.tau2_standard, `${a.tau2_standard}, ${a.tau2_robust}`);
    for (const s of [1e-6, 1e-4, 1e-2, 1e3, 1e6]) {
      const b = ctx.robustTau2(yi.map(y => y * s), vi.map(v => v * s * s), method);
      close(b.tau2_standard / (s * s), a.tau2_standard, `x${s} standard`); close(b.tau2_robust / (s * s), a.tau2_robust, `x${s} robust`);
    }
    const c = ctx.robustTau2(yi.map(y => y + 1000), vi, method);
    assert.ok(Math.abs(c.tau2_robust - a.tau2_robust) < 1e-8 && Math.abs(c.tau2_standard - a.tau2_standard) < 1e-8, '+1000');
    const o = [13, 3, 7, 0, 9, 5, 1, 10, 2, 8, 6, 4, 12, 11];
    const d = ctx.robustTau2(o.map(i => yi[i]), o.map(i => vi[i]), method);
    close(d.tau2_robust, a.tau2_robust, 'row order');
  });
}
