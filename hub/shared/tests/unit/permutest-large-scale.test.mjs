// The permutation test's Paule-Mandel search stopped at 2^30, so its p-value changed with the outcome's units.
// R values (R + metafor 5.2.1) are those stored by draft PR #491's tau-bracketing-reference.R; they were not re-run here:
//   f <- rma(c(-2,1,0,4,-1), c(1,2,3,1,2), mods=~x, method="PM", test="adhoc", control=list(tol=1e-12))   # x <- 0:4
//   f$zval[2]; permutest(f, exact=TRUE)$pval[2]          # t and p do not depend on the outcome's scale
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Perm from '../../../../shared/permutest.js';

const y = [-2, 1, 0, 4, -1], v = [1, 2, 3, 1, 2], x = [0, 1, 2, 3, 4];
const R = { t: 0.747795309811705, p: 0.566666666666667 };
const run = (s, opts) => Perm.permTestSlope(y.map((a) => a * s), v.map((a) => a * s * s), x, opts);

for (const s of [1, 1000, 60000, 1e10, 1e60]) {
  test(`slope t and exact permutation p equal metafor with outcomes x ${s}`, () => {
    const r = run(s);
    assert.ok(Math.abs(r.tObs - R.t) < 1e-9, `t ${r.tObs} vs R ${R.t}`);
    assert.ok(Math.abs(r.p - R.p) < 1e-12, `p ${r.p} vs R ${R.p}`);
    assert.equal(r.nperm, 120);
  });
}

test('the Monte-Carlo p does not depend on the outcome scale', () => {
  const opts = { exactMax: 4, nperm: 500 };
  assert.equal(run(60000, opts).p, run(1, opts).p);
});

test('an unresolved search gives no p-value rather than a wrong one', () => {
  const r = Perm.permTestSlope([-1e308, 1e308, 0, 1e308], [1, 1, 1, 1], [0, 1, 2, 3]);
  assert.ok(Number.isNaN(r.p));
});
