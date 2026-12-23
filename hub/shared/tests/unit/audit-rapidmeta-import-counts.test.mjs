import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../../../shared/rapidmeta-import.js');

const trial = (o) => Object.assign({ name: 'T', tE: 10, tN: 100, cE: 20, cN: 100 }, o);

test('missing (null) counts are skipped, not read as zero events', () => {
  for (const bad of [{ tE: null }, { cE: null }, { tN: null }, { cN: null }, { tE: '' }, { cE: ' ' }, { tE: true }]) {
    const r = R.toStudies({ trials: [trial(bad)] });
    assert.equal(r.studies.length, 0, JSON.stringify(bad));
    assert.equal(r.skipped.length, 1, JSON.stringify(bad));
  }
});

test('numeric strings are read as numbers, and a zero cell with a string neighbour is corrected arithmetically', () => {
  const a = R._logFromCounts({ tE: '0', tN: '50', cE: '12', cN: '50' });
  const b = R._logFromCounts({ tE: 0, tN: 50, cE: 12, cN: 50 });
  assert.ok(a && b);
  assert.equal(a.est, b.est);
  assert.equal(a.se, b.se);
});

test('ordinary counts unchanged', () => {
  const r = R._logFromCounts({ tE: 10, tN: 100, cE: 20, cN: 100 });
  assert.ok(Math.abs(r.est - Math.log((10 * 80) / (90 * 20))) < 1e-12);
});
