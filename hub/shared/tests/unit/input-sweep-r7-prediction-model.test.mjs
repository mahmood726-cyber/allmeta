// Input sweep r7: prediction-model num() read an empty string as 0, so an empty SE became SE = 0 (Codex claim, run before the fix).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
globalThis.window = globalThis;
createRequire(import.meta.url)(resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)), 'prediction-model.js'));
const PM = globalThis.AlmPredictionModel;
test('an empty SE falls through to the confidence interval, it is not SE = 0', () => {
  const r = PM.cstat([{ cstat: 0.75, se: '', cilb: 0.70, ciub: 0.80 }], {})[0];
  assert.equal(r.seSource, 'Confidence Interval');
  assert.ok(r.se > 0.02 && r.se < 0.2, String(r.se));
});
test('an empty SE with nothing else to go on has no standard error at all', () => {
  const r = PM.cstat([{ cstat: 0.75, se: '   ' }], {})[0];
  assert.equal(r.seSource, null);
  assert.ok(Number.isNaN(r.se));
});
test('a real SE is still used', () => {
  assert.equal(PM.cstat([{ cstat: 0.75, se: 0.02 }], {})[0].seSource, 'Standard Error');
});
