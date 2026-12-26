// GRADE rates imprecision by whether the confidence interval crosses the thresholds of appreciable effect. An interval
// lying between them (RR 0.99, 0.97 to 1.02 with 0.75 and 1.25) crosses neither; one with an estimate of exactly 1
// that reaches past both (RR 1, 0.5 to 2) crosses both.
// Run from the repository root: node --test hub/shared/tests/unit/grade-rules-imprecision-thresholds.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const G = createRequire(import.meta.url)('../../../../shared/grade-rules.js');
const imp = (effect, ciLo, ciHi, type = 'RR', t = [0.75, 1.25]) => G.suggest({ effectType: type, effect, ciLo, ciHi }, { mcidLo: t[0], mcidHi: t[1] }).imp;

test('an interval between the two thresholds suggests no downgrade', () => {
  for (const [e, l, h] of [[0.99, 0.97, 1.02], [1, 0.95, 1.05], [1.05, 0.98, 1.12]]) {
    assert.equal(imp(e, l, h).level, 0, `${e} (${l} to ${h})`);
    assert.match(imp(e, l, h).rule, /excludes both appreciable benefit and appreciable harm/);
  }
  assert.equal(imp(-0.1, -0.4, 0.2, 'RD', [-0.5, 0.5]).level, 0);
});
test('an estimate exactly at no effect is judged against the thresholds that were given', () => {
  assert.equal(imp(1, 0.5, 2).level, 2);
  assert.equal(imp(1, 0.7, 1.1).level, 1);
  assert.equal(imp(1, 0.8, 1.4).level, 1);
  assert.doesNotMatch(imp(1, 0.5, 2).rule, /no appreciable-effect thresholds were given/);
});
test('intervals that cross a threshold, and rows without thresholds, are judged as before', () => {
  assert.equal(imp(0.6, 0.5, 0.7).level, 0);
  assert.equal(imp(0.7, 0.6, 0.9).level, 1);
  assert.equal(imp(0.8, 0.5, 1.4).level, 2);
  assert.equal(imp(1, 0.5, 2, 'RR', ['', '']).level, 1);
});
test('a limit exactly at no effect does not exclude it, and thresholds on one side of no effect are not benefit and harm', () => {
  assert.equal(imp(1, 1, 1.4).level, 1);
  assert.doesNotMatch(imp(1, 1, 1.4).rule, /excludes no effect/);
  assert.equal(imp(0.6, 0.55, 0.7, 'RR', [0.5, 0.8]).level, 1);
});
