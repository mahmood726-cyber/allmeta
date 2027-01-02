// Audit L2 (23 Dec 2026): engines read a missing (null / "" / true) effect or variance as 0 or 1 and fitted it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const CD = require('../../../../shared/cross-design.js');
const ML = require('../../../../shared/multilevel-reml.js');
const LS = require('../../../../shared/location-scale.js');
const NM = require('../../../../shared/nma-multiarm-v1.js');
const BAD = [null, '', '  ', true, undefined];

for (const bad of BAD) {
  const tag = JSON.stringify(bad);
  test(`cross-design refuses yi = ${tag}`, () => {
    const rows = [{ yi: bad, vi: .1, design: 'rct' }, { yi: 1, vi: .1, design: 'rct' }, { yi: .8, vi: .1, design: 'obs' }];
    for (const f of [CD.fit_naive, CD.fit_powerPrior, CD.fit_designBias]) assert.throws(() => f(rows), RangeError);
  });
  test(`cross-design refuses vi = ${tag}`, () => {
    assert.throws(() => CD.fit_naive([{ yi: .2, vi: bad, design: 'rct' }, { yi: 1, vi: .1, design: 'obs' }]), RangeError);
  });
  test(`multilevel-reml refuses y = ${tag}`, () => {
    assert.throws(() => ML.fit([{ cluster: 'a', y: bad, v: .1 }, { cluster: 'a', y: 1, v: .1 }, { cluster: 'b', y: .5, v: .1 }]), RangeError);
  });
  test(`location-scale refuses yi = ${tag}`, () => {
    const Z = [1, 2, 3, 4, 5].map(v => [1, v]);
    assert.throws(() => LS.fit([bad, 1, .5, .2, .9], [.1, .1, .1, .1, .1], Z.map(() => [1]), Z, {}), RangeError);
  });
  test(`nma-multiarm refuses est and se = ${tag}`, () => {
    const mk = (est, se) => [{ study: 'a', t1: 'A', t2: 'B', est, se }, { study: 'b', t1: 'A', t2: 'B', est: .5, se: .1 }];
    const a = NM.analyse(mk(bad, .1), {}); assert.equal(a.ok, false); assert.match(a.error, /numbers/);
    const b = NM.analyse(mk(.3, bad), {}); assert.equal(b.ok, false); assert.match(b.error, /numbers/);
  });
}
test('ordinary numeric input is unchanged', () => {
  const r = ML.fit([{ cluster: 'a', y: '0.2', v: .1 }, { cluster: 'a', y: 1, v: .1 }, { cluster: 'b', y: .5, v: .1 }]);
  assert.ok(Number.isFinite(r.mu));
  assert.ok(CD.fit_naive([{ yi: .2, vi: .1, design: 'rct' }, { yi: 1, vi: .1, design: 'obs' }]).mu > 0);
});

const CN = require('../../../../shared/cross-network-synthesis.js');
for (const bad of BAD) {
  test(`cross-network-synthesis skips a row with yi = ${JSON.stringify(bad)}`, () => {
    const f = CN.fit([{ contrast: 'A', yi: bad, vi: .1, design: 'rct' }, { contrast: 'A', yi: 1, vi: .1, design: 'rct' }]);
    assert.equal(f.contrasts.A.mu_anchor, 1);
    assert.equal(f.contrasts.A.k_rct, 1);
  });
}
