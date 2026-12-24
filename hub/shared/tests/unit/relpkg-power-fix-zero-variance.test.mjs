// Related-package register row 116 (metapower mpower): the variance of the log odds ratio is rounded to 3 decimals
// (that of d to 5); for large studies it rounds to 0, the noncentrality is infinite and R returns a power of
// exactly 1. The power page shows two columns. Its exact column is right (pinned in relpkg-power-metapower.test.mjs),
// but its "as metapower returns it" column showed "NaN (R gives no value)" in this regime, which is not what R returns
// (1 - pnorm(c - Inf) + pnorm(-c - Inf) = 1 in R), and gave no note about the rounding to 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const M = createRequire(import.meta.url)(join(here, '..', '..', '..', '..', 'powerma', 'metapower.js'));

test('normal distribution function at plus and minus infinity', () => {
  assert.equal(M._pnorm(Infinity), 1); assert.equal(M._pnorm(-Infinity), 0);
});

test('row 116: odds ratio 1.02 from 80,000 per study: the metapower column is 1 (variance rounded to 0), the exact column 0.516, and a note says why', () => {
  // 20100 19900 19900 20100: ln OR = 2 ln(20100 / 19900) = 0.0200, v = 2 / 20100 + 2 / 19900 = 0.000200; two studies:
  // ncp = 0.0200 / sqrt(0.0001) = 2.00, power = Phi(0.04) + Phi(-3.96) = 0.516
  for (const tt of ['two-tailed', 'one-tailed']) {
    const r = M.mpower({ studySize: 80000, k: 2, i2: 0.5, esType: 'or', conTable: [20100, 19900, 19900, 20100], testType: tt });
    assert.equal(r.r.variance, 0); assert.equal(r.r.fixed, 1, tt + ' common-effect'); assert.equal(r.r.random, 1, tt + ' random-effects');
    assert.ok(r.notes.some((t) => /rounds to 0/.test(t) && /exactly 1/.test(t)), JSON.stringify(r.notes));
    if (tt === 'two-tailed') assert.ok(Math.abs(r.exact.fixed - 0.516) < 0.001, String(r.exact.fixed));
    assert.ok(r.exact.random < 0.5);
  }
});

test('row 116 neighbour: d = 0.001 with one million per study (variance 0.000004 rounds to 0.00000): metapower column 1, exact column 0.35', () => {
  const r = M.mpower({ effectSize: 0.001, studySize: 1e6, k: 10, i2: 0, esType: 'd' });
  assert.equal(r.r.variance, 0); assert.equal(r.r.fixed, 1); assert.equal(r.r.random, 1);
  assert.ok(Math.abs(r.exact.fixed - 0.3526) < 0.0005);        // ncp = 0.001 / sqrt(4e-6 / 10) = 1.5811
  assert.ok(r.notes.some((t) => /rounds to 0/.test(t)));
  // no effect and a variance of 0: 0 / 0, R gives NaN; the exact column is the level
  const z = M.mpower({ effectSize: 0, studySize: 1e6, k: 10, i2: 0, esType: 'd' });
  assert.ok(Number.isNaN(z.r.fixed)); assert.ok(Math.abs(z.exact.fixed - 0.05) < 1e-12);
});
