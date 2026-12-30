// Fresh metafor::gosh reference for HSk at k=9 (the prior generator caps HSk at k=8).
// node --test gosh/tests/hsk-nine-r.test.cjs
// GOSH_HSK_PLANT=1 deliberately corrupts one higher-order tau2 and MUST fail.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../estimators.js');
const ref = require('../../hub/shared/tests/fixtures/gosh-hsk-nine-reference.json');
const cases = [
  { id: 'mixed_precision', yi: [-.8, .1, .6, -.3, 1.2, .4, -.5, .9, .2],
    sei: [.08, .4, .15, .3, .12, .5, .2, .25, .1] },
  { id: 'zero_heterogeneity', yi: [.20, .21, .19, .22, .18, .205, .195, .215, .185],
    sei: [.1, .2, .15, .3, .12, .25, .18, .22, .16] },
  { id: 'outlier_last', yi: [-.12, .08, .04, -.06, .11, -.03, .02, .09, 2.4],
    sei: [.15, .2, .12, .18, .25, .14, .3, .16, .1] },
];
test('reference provenance and production page wiring', () => {
  assert.equal(ref.schema, 'gosh-hsk-nine-reference-v1');
  assert.match(ref.R, /^R version 4\.6\.0/);
  assert.equal(ref.metafor, '5.2.1');
  assert.match(ref.call, /metafor::gosh/);
  assert.deepEqual(ref.cases.map(c => c.id), cases.map(c => c.id));
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /<script src="estimators\.js"><\/script>/);
  assert.match(html, /<script src="\.\.\/shared\/ma-core\.js"><\/script>/);
});
for (const [ci, d] of cases.entries()) test(`HSk nine-study enumeration vs R: ${d.id}`, () => {
  const r = ref.cases[ci];
  assert.deepEqual(r.yi, d.yi);
  assert.deepEqual(r.sei, d.sei);
  const got = E.enumerate(d.yi, d.sei, 'HSk');
  assert.equal(got.n, 511);
  assert.equal(got.nFit, 511);
  assert.equal(got.nRFails, 0);
  assert.deepEqual([...got.mask], r.mask, 'exact membership and order');
  assert.deepEqual([...got.size], r.size, 'subset cardinalities');
  assert.deepEqual([...r.mask].sort((a, b) => a - b), Array.from({length: 511}, (_, i) => i + 1));
  assert.equal(r.size.filter(k => k >= 3).length, 466);
  if (process.env.GOSH_HSK_PLANT === '1' && ci === 0) {
    // Realistic result defect: a stale/incorrect tau2 in the first three-study fit.
    // Only this in-memory result changes; the engine and oracle remain untouched.
    got.tau2[r.size.findIndex(k => k === 3)] += .01;
  }
  let maxError = 0;
  for (const q of ['estimate', 'QE', 'I2', 'H2', 'tau2']) {
    assert.equal(r[q].length, got.n);
    for (let i = 0; i < got.n; i++) {
      const actual = got[q][i], expected = r[q][i];
      const error = Math.abs(actual - expected);
      maxError = Math.max(maxError, error);
      assert.ok(Number.isFinite(actual) && Number.isFinite(expected) && error <= 1e-6,
        `${d.id} mask=${r.mask[i]} k=${r.size[i]} ${q}: page=${actual} R=${expected} absError=${error} > 1e-6`);
    }
  }
  console.log(`${d.id}: 511 subset fits (466 with k>=3); max absolute error=${maxError}`);
});
