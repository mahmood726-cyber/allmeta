import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../../../../shared/data-checks.js');
const mk = (o) => Object.assign({ label: 'x', ev1: 10, n1: 100, ev0: 20, n0: 100 }, o);
const base = [mk({}), mk({ ev1: 12, ev0: 25 }), mk({ ev1: 8, ev0: 15 }), mk({ ev1: 9, ev0: 18 })];

test('a missing or non-numeric count is reported, not thrown', () => {
  for (const bad of [{ ev1: NaN }, { n1: undefined }, { ev1: null }, { n0: Infinity }]) {
    let out;
    assert.doesNotThrow(() => { out = D.check('binary', base.concat(mk(bad))); }, JSON.stringify(bad));
    const f = out.find(x => x.code === 'MISSING_VALUE');
    assert.ok(f, JSON.stringify(bad));
    assert.equal(f.severity, 'error');
    assert.deepEqual(Array.from(f.rows), [5]);
  }
});

test('complete data gives no MISSING_VALUE', () => {
  assert.equal(D.check('binary', base).some(x => x.code === 'MISSING_VALUE'), false);
});
