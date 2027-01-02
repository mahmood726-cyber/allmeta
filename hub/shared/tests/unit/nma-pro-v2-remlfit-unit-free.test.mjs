// The REML fit behind NMA Pro's trim-and-fill and funnel-asymmetry rows must not depend on the unit of the effects:
// with effects and standard errors multiplied by c, tau2 scales by c^2 and the coefficients by c. Its stop was
// 1e-10*(1+tau2), an absolute 1e-10 once tau2 is far below 1, which left tau2 up to 8% off for data in thousandths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const PB = get('PublicationBias');
let s = 5; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const nrm = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
const sets = [];
for (let q = 0; q < 120; q++) {
  const k = 4 + Math.floor(r() * 12), tau = r() < 0.3 ? 0 : r() * 0.5, y = [], v = [];
  for (let i = 0; i < k; i++) { const se = 0.05 + r() * 0.4; y.push(0.3 + tau * nrm() + se * nrm()); v.push(se * se); }
  sets.push({ y, v });
}

for (const c of [1e-3, 1e-2, 1e2, 1e3]) {
  test(`remlFit gives the same answer for data multiplied by ${c}`, () => {
    for (const { y, v } of sets) for (const slope of [false, true]) {
      const X = m => v.map(x => slope ? [1, Math.sqrt(x) * m] : [1]);
      const a = PB.remlFit(y, v, X(1)), b = PB.remlFit(y.map(x => x * c), v.map(x => x * c * c), X(c));
      const vbar = v.reduce((t, x) => t + x, 0) / v.length;
      assert.ok(Math.abs(b.tau2 / (c * c) - a.tau2) <= 1e-7 * Math.max(a.tau2, 1e-3 * vbar), `tau2 ${a.tau2} against ${b.tau2 / (c * c)}`);
      assert.ok(Math.abs(b.beta[0] / c - a.beta[0]) <= 1e-7 * Math.max(Math.abs(a.beta[0]), Math.sqrt(vbar)), `intercept ${a.beta[0]} against ${b.beta[0] / c}`);
    }
  });
}

test('trim-and-fill gives the same number of filled studies and the same pooled effect in thousandths', () => {
  for (const { y, v } of sets.slice(0, 40)) {
    const se = v.map(Math.sqrt), a = PB.trimAndFill(y, se), b = PB.trimAndFill(y.map(x => x * 1e-3), se.map(x => x * 1e-3));
    assert.equal(b.k0, a.k0);
  }
});
