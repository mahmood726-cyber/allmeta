// HTA NetworkMetaAnalysis: edge cases found in the review of the December 2026 NMA changes.
// Expected values are closed form: three two-arm studies in one loop, so the indirect effect is the sum of the other two
// contrasts (Bucher) and the inconsistency Q is z squared.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';
const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail });
const hr = (study, t1, t2, logHR, se) => [{ study, treatment: t1, n: 50, hr: 1 }, { study, treatment: t2, n: 50, hr: Math.exp(logHR), seLogHR: se }];
const bin = (study, ...arms) => arms.map(([treatment, events]) => ({ study, treatment, events, n: 50 }));
async function run(rows, type) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' });
  e.setData(rows, type);
  return e.run();
}

test('very precise two-arm studies (variance below 1e-10): the consistency check does not stop the fit', async () => {
  const s = 5e-6, r = await run([...hr('1', 'A', 'B', 0.1, s), ...hr('2', 'B', 'C', 0.2, s), ...hr('3', 'A', 'C', 0.30001, s)], 'hr');
  const ab = r.consistency.nodeSplitting.find(n => n.comparison === 'A vs B');
  assert.ok(Math.abs(ab.indirect.effect - 0.10001) < 1e-9);
  assert.ok(Math.abs(ab.indirect.se / (s * Math.SQRT2) - 1) < 1e-6);
  assert.ok(Math.abs(r.consistency.globalTest.Q - 4 / 3) < 1e-3);   // (1e-5)^2 / (3 s^2); rounding of a sum near 1e10
});

test('two arms of one study with the same treatment are not a comparison to split', async () => {
  const r = await run([...bin('1', ['A', 10], ['B', 10], ['B', 15]), ...bin('2', ['A', 10], ['C', 18]), ...bin('3', ['B', 10], ['C', 15])], 'binary');
  assert.deepEqual(Array.from(r.consistency.nodeSplitting, n => n.comparison).sort(), ['A vs B', 'A vs C', 'B vs C']);
});

test('a hazard ratio without a usable standard error or value is refused, not given a variance of 0.1', async () => {
  for (const se of [undefined, null, 0, NaN, -0.2]) await assert.rejects(run([...hr('1', 'A', 'B', 0.1, se), ...hr('2', 'B', 'C', 0.2, 0.1)], 'hr'), /standard error|variance/i, String(se));
  await assert.rejects(run(hr('1', 'A', 'B', NaN, 0.1), 'hr'), /hazard ratio/i);
  const [a, b] = hr('1', 'A', 'B', 0.1); b.variance = 0.04;   // a variance instead of a standard error stays accepted
  assert.ok(Math.abs((await run([a, b], 'hr')).effects[0].se - 0.2) < 1e-12);
});
