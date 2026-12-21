import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../../p-curve/puni-star.js');
// R 4.6.0: qnorm(.025, lower.tail=FALSE)*sqrt(.04); independent Mills expansion
// Q(a)=phi(a)/a * sum_{n=0}^{12} (-1)^n (2n-1)!!/a^(2n).
// Solve the boundary effect score with uniroot(tol=1e-11).
const cases = [
  { y: 0.3921, est: -372.73135908395597, ll: 16.281571220433985 },
  { y: 0.3919, est: 431.44065201326009, ll: 16.57019469043464 },
];

for (const c of cases) {
  test(`stable truncated likelihood at the boundary optimum for y=${c.y}`, () => {
    const M = P._prepare([c.y, c.y], [0.04, 0.04], {});
    assert.ok(Math.abs(P._loglik(M, c.est, 0, 0).f - c.ll) < 1e-12);
  });
  for (const side of ['right', 'left']) {
    test(`near-threshold ${side} fit selects the finite boundary maximum for y=${c.y}`, () => {
      const sign = side === 'right' ? 1 : -1;
      const r = P.fit([sign*c.y, sign*c.y], [0.04, 0.04], { side });
      assert.equal(r.tau2, 0);
      assert.ok(Math.abs(sign*r.est - c.est) < 1e-6, `${r.est} vs ${sign*c.est}`);
      assert.ok(Math.abs(r.logLik - c.ll) < 1e-12);
      assert.equal(r.Lhet, 0);
      const csv = P.toCSV(r).trim().split(/\r?\n/);
      assert.ok(Math.abs(Number(csv[1].split(',')[1]) - sign*c.est) < 1e-6);
      assert.equal(Number(csv[2].split(',')[1]), 0);
    });
  }
}

test('likelihood ranks the boundary optimum above the former spurious optimum', () => {
  const M = P._prepare([0.3921, 0.3921], [0.04, 0.04], {});
  const boundary = P._loglik(M, cases[0].est, 0, 0).f;
  const spurious = P._loglik(M, -37685.39067148629, 4.000000010846386, 0).f;
  assert.ok(Math.abs(spurious - 16.281570935901708) < 1e-12);
  assert.ok(boundary > spurious + 2.8e-7);
});

for (const side of ['right', 'left']) {
  test(`near-ridge ${side} refusal reports numerical uncertainty, not nonexistence`, () => {
    const sign = side === 'right' ? 1 : -1;
    const yi = [sign * 0.391993, sign * 0.391993], vi = [0.04, 0.04];
    const M = P._prepare(yi, vi, { side });
    // Independent 80-digit normal-tail calculation, solving phi(a)/Q(a)-a =
    // (y-ycv)/sqrt(v): d=-196954.693073626..., ll-ridge=1.03115890145e-12.
    // A finite point beats the ridge, but by less than the certification tolerance.
    const gain = P._loglik(M, -196954.693073626, 0, 0).f - M.ridge.sup;
    assert.ok(gain > 0 && gain < 1e-10, String(gain));
    assert.throws(() => P.fit(yi, vi, { side }), e => {
      assert.equal(e.refusal, true);
      assert.match(e.message, /numerical uncertainty/i);
      assert.match(e.message, /finite maximum may still exist/i);
      assert.doesNotMatch(e.message, /has no finite maximum|likelihood keeps rising/i);
      return true;
    });
  });
}
