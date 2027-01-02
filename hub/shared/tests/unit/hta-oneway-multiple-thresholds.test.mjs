// HTA one-way threshold analysis: a net benefit that crosses zero twice inside the range has the same sign at both
// ends, so the whole-range bisection found nothing and the result said "no threshold, Current optimal throughout"
// while 41 of its own 101 evaluation points had a non-negative net benefit. Roots here are known in closed form.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const { ThresholdAnalysisEngine } = require('../../../../HTA/src/engine/thresholdAnalysis.js');
const engine = new ThresholdAnalysisEngine({ tolerance: 1e-9 });
const WTP = 30000;
// incremental net benefit = scale * f(x)
const model = f => p => ({ cost: 0, qaly: f(p.x) / WTP, comparatorCost: 0, comparatorQaly: 0 });

test('two crossings inside the range are both found', () => {
  const r = engine.oneway(model(x => -(x - 2.03) * (x - 6.11)), 'x', [0, 10], WTP, 100);
  assert.equal(r.thresholdExists, true);
  assert.equal(r.thresholds.length, 2);
  assert.ok(Math.abs(r.thresholds[0] - 2.03) < 1e-8, String(r.thresholds[0]));
  assert.ok(Math.abs(r.thresholds[1] - 6.11) < 1e-8, String(r.thresholds[1]));
  assert.equal(r.threshold, r.thresholds[0]);
  assert.equal(r.multipleThresholds, true);
  assert.equal(r.optimalBelow, 'Current');
  assert.equal(r.optimalAbove, 'New');
});
test('three crossings: all listed, and the reported threshold is one of them', () => {
  const r = engine.oneway(model(x => (x - 1.5) * (x - 4.25) * (x - 8.75)), 'x', [0, 10], WTP, 100);
  assert.deepEqual(r.thresholds.map(v => Math.round(v * 1e6) / 1e6), [1.5, 4.25, 8.75]);
  assert.ok(r.thresholds.some(v => Math.abs(v - r.threshold) < 1e-6));
});
test('one crossing: unchanged, and listed once', () => {
  const r = engine.oneway(model(x => 3.7 - x), 'x', [0, 10], WTP, 100);
  assert.ok(Math.abs(r.threshold - 3.7) < 1e-8);
  assert.equal(r.thresholds.length, 1);
  assert.equal(r.multipleThresholds, false);
  assert.equal(r.optimalBelow, 'New');
  assert.equal(r.optimalAbove, 'Current');
});
test('no crossing: still none', () => {
  const r = engine.oneway(model(x => 1 + x * x), 'x', [0, 10], WTP, 100);
  assert.equal(r.thresholdExists, false);
  assert.equal(r.threshold, null);
  assert.deepEqual(r.thresholds, []);
  assert.equal(r.optimalBelow, 'New');
});
test('HTA service worker: activating drops the cache that holds the earlier threshold engine', async () => {
  const handlers = {}, deleted = [];
  const caches = { keys: async () => ['hta-pro-v1.0.10-rpackage-bench', 'another-app'], delete: async k => { deleted.push(k); return true; } };
  const self = { addEventListener: (n, f) => { handlers[n] = f; }, clients: { claim: async () => {} } };
  vm.runInNewContext(readFileSync(new URL('../../../../HTA/service-worker.js', import.meta.url), 'utf8'), { self, caches, console: { log() {} }, URL });
  let done; handlers.activate({ waitUntil: p => { done = p; } }); await done;
  assert.deepEqual(deleted, ['hta-pro-v1.0.10-rpackage-bench']);
});
