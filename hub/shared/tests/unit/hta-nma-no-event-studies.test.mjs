// HTA network meta-analysis: a study with no event in any arm must not move the result. With the 0.5 increment its
// "effect" was log((n2 + 0.5)/(n1 + 0.5)), the ratio of the arm sizes. meta::pairwise() + netmeta leave such a study out
// (allstudies = FALSE); reference values below are netmeta 3.x, common effect, sm = "OR" (run in webR, 2 Jan 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const M = require('../../../../HTA/src/engine/nma.js');
const NMA = M.NetworkMetaAnalysis || M;
const base = [
  ['S1', 'A', 12, 100], ['S1', 'B', 20, 100],
  ['S2', 'A', 8, 80], ['S2', 'B', 15, 90],
  ['S3', 'B', 18, 120], ['S3', 'C', 10, 110],
  ['S4', 'A', 9, 100], ['S4', 'C', 7, 95]
].map(([study, treatment, events, n]) => ({ study, treatment, events, n }));
const fit = rows => { const m = new NMA({ referenceArm: 'A' }); m.setData(rows.map(r => ({ ...r })), 'binary'); return m.runFrequentistNMA(); };

test('a no-event study with very unequal arms leaves every estimate where it was', () => {
  const ref = fit(base);
  const plus = fit(base.concat([{ study: 'Z', treatment: 'A', events: 0, n: 20 }, { study: 'Z', treatment: 'B', events: 0, n: 400 }]));
  ref.effects.forEach((e, i) => {
    assert.ok(Math.abs(plus.effects[i].mean - e.mean) < 1e-12, e.treatment + ': ' + plus.effects[i].mean + ' v ' + e.mean);
    assert.ok(Math.abs(plus.effects[i].se - e.se) < 1e-12);
  });
  assert.equal(plus.df, ref.df);
  assert.deepEqual(plus.excludedStudies, [{ study: 'Z', reason: 'no events in any arm' }]);
  assert.deepEqual(ref.excludedStudies, []);
});
test('the same for a study where every patient in every arm has the event', () => {
  const ref = fit(base);
  const plus = fit(base.concat([{ study: 'Y', treatment: 'B', events: 15, n: 15 }, { study: 'Y', treatment: 'C', events: 300, n: 300 }]));
  ref.effects.forEach((e, i) => assert.ok(Math.abs(plus.effects[i].mean - e.mean) < 1e-12));
  assert.equal(plus.excludedStudies[0].reason, 'events in every patient of every arm');
});
test('a three-arm study with events in one arm only is kept whole', () => {
  const plus = fit(base.concat([{ study: 'W', treatment: 'A', events: 0, n: 50 }, { study: 'W', treatment: 'B', events: 0, n: 50 }, { study: 'W', treatment: 'C', events: 4, n: 50 }]));
  assert.deepEqual(plus.excludedStudies, []);
  assert.equal(plus.df, fit(base).df + 2);
});
test('a no-event study that is the only link to a treatment: a clear refusal, not "Matrix is singular"', async () => {
  const rows = base.slice(0, 4).concat([{ study: 'Z', treatment: 'B', events: 0, n: 120 }, { study: 'Z', treatment: 'C', events: 0, n: 110 }]);
  assert.throws(() => fit(rows), /not fully connected once the studies that carry no information are left out \(Z: no events in any arm\)/);
  const m = new NMA({ referenceArm: 'A' }); m.setData(rows.map(r => ({ ...r })), 'binary');
  await assert.rejects(() => m.run(), /Z: no events in any arm/);
});
test('the page names the studies left out', () => {
  const ui = readFileSync(new URL('../../../../HTA/src/ui/advancedSynthesis.js', import.meta.url), 'utf8');
  assert.match(ui, /r\.excludedStudies && r\.excludedStudies\.length/);
});
test('HTA service worker: activating drops the cache that holds the earlier NMA engine', async () => {
  const handlers = {}, deleted = [];
  const caches = { keys: async () => ['hta-pro-v1.0.10-rpackage-bench', 'another-app'], delete: async k => { deleted.push(k); return true; } };
  const self = { addEventListener: (n, f) => { handlers[n] = f; }, clients: { claim: async () => {} } };
  vm.runInNewContext(readFileSync(new URL('../../../../HTA/service-worker.js', import.meta.url), 'utf8'), { self, caches, console: { log() {} }, URL });
  let done; handlers.activate({ waitUntil: p => { done = p; } }); await done;
  assert.deepEqual(deleted, ['hta-pro-v1.0.10-rpackage-bench']);
});
