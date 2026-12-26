// shared/trimfill.js pools through AlmMaCore. Without it, _pool used to fall back to a fixed-effect pool for EVERY method,
// so trimAndFill(..., {method: "REML"}) silently returned the fixed-effect number (hackshaw1998: 0.1556 instead of 0.1745).
// Now a random-effects method without ma-core throws; method "FE" keeps its explicit fixed-effect path (funnel-plot uses it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const yi = [0.1655, 0.3716, 0.52, 0.05, 0.9, 0.31, 0.12, 0.44, 0.7, 0.2];
const vi = [0.0188, 0.033, 0.05, 0.02, 0.09, 0.04, 0.03, 0.06, 0.08, 0.025];

test('random-effects trim and fill without ma-core throws instead of pooling fixed-effect', () => {
  delete globalThis.AlmMaCore;
  const tf = require('../../../../shared/trimfill.js');
  for (const method of ['REML', 'DL', 'PM']) {
    assert.throws(() => tf.trimAndFill(yi, vi, { method, side: 'left' }), /ma-core/i, method);
  }
});

test('FE without ma-core still works (explicit fixed-effect path) and equals the ma-core FE pool', () => {
  delete globalThis.AlmMaCore;
  const tf = require('../../../../shared/trimfill.js');
  const a = tf.trimAndFill(yi, vi, { method: 'FE', side: 'left' });
  globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
  const b = tf.trimAndFill(yi, vi, { method: 'FE', side: 'left' });
  assert.ok(Math.abs(a.mu - b.mu) < 1e-12, `${a.mu} vs ${b.mu}`);
});
