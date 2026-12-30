// ROBINS-E structure (24 March 2024 template): variant selection, triage and skip rules.
// The oracle values are item numbers and conditions taken from the template's "If ..." rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../../../../robins-e/robins-e-structure.js');

test('triage: Y/PY to B2, B3 or B4 means very high risk, otherwise continue', () => {
  assert.equal(S.triageVeryHigh({ B1: 'N', B2: 'PY' }), true);
  assert.equal(S.triageVeryHigh({ B3: 'Y' }), true);
  assert.equal(S.triageVeryHigh({ B4: 'PY' }), true);
  assert.equal(S.triageVeryHigh({ B1: 'Y', B2: 'N', B3: 'PN', B4: 'N' }), false);
});
test('B2 is asked only when B1 is N/PN', () => {
  const b2 = S.PRELIM.find(i => i.id === 'B2');
  assert.equal(b2.reached({ B1: 'N' }), true); assert.equal(b2.reached({ B1: 'Y' }), false);
});
test('domain 1 variant: b only when C7 and C8 are both Y/PY', () => {
  assert.equal(S.d1Variant({ C5: 'Y', C6: 'N', C7: 'Y', C8: 'PY' }), 'b');
  assert.equal(S.d1Variant({ C5: 'Y', C6: 'N', C7: 'Y', C8: 'N' }), 'a');
  assert.equal(S.d1Variant({ C5: 'N' }), 'a');
});
test('domain 2 variant: a (N/PN C5), b (Y/PY C5 and C6), c (Y/PY C5, N/PN C6, Y/PY C7)', () => {
  assert.equal(S.d2Variant({ C5: 'N' }), 'a');
  assert.equal(S.d2Variant({ C5: 'Y', C6: 'PY' }), 'b');
  assert.equal(S.d2Variant({ C5: 'Y', C6: 'N', C7: 'Y' }), 'c');
  assert.equal(S.d2Variant({ C5: 'Y', C6: 'N', C7: 'N' }), null);
});
test('domain 1 variant a skip rules', () => {
  const p = { C5: 'N' };
  assert.deepEqual(S.reachedItems(1, p, { '1.1': 'SN' }), ['1.1', '1.4']);
  assert.deepEqual(S.reachedItems(1, p, { '1.1': 'WN' }), ['1.1', '1.2', '1.3', '1.4']);
  assert.deepEqual(S.reachedItems(1, p, { '1.1': 'Y' }), ['1.1', '1.2', '1.3', '1.4']);
});
test('domain 1 variant b skip rules', () => {
  const p = { C5: 'Y', C6: 'N', C7: 'Y', C8: 'Y' };
  assert.deepEqual(S.reachedItems(1, p, { '1.1': 'N' }), ['1.1', '1.4', '1.5']);
  assert.deepEqual(S.reachedItems(1, p, { '1.1': 'Y', '1.2': 'SN' }), ['1.1', '1.2', '1.5']);
  assert.deepEqual(S.reachedItems(1, p, { '1.1': 'Y', '1.2': 'WN' }), ['1.1', '1.2', '1.3', '1.5']);
});
test('domain 2: 2.3 needs SY/WY on 2.2; 2.4 also needs N/PN/WY on 2.3', () => {
  const p = { C5: 'N' };
  assert.deepEqual(S.reachedItems(2, p, { '2.2': 'N' }), ['2.1', '2.2']);
  assert.deepEqual(S.reachedItems(2, p, { '2.2': 'SY', '2.3': 'SY' }), ['2.1', '2.2', '2.3']);
  assert.deepEqual(S.reachedItems(2, p, { '2.2': 'WY', '2.3': 'WY' }), ['2.1', '2.2', '2.3', '2.4']);
  assert.deepEqual(S.reachedItems(2, p, { '2.2': 'SY', '2.3': 'N' }), ['2.1', '2.2', '2.3', '2.4']);
});
test('domain 3 chain', () => {
  assert.deepEqual(S.reachedItems(3, {}, { '3.1': 'Y', '3.3': 'N' }), ['3.1', '3.3']);
  assert.deepEqual(S.reachedItems(3, {}, { '3.1': 'N', '3.2': 'N', '3.3': 'N' }), ['3.1', '3.2', '3.3', '3.6', '3.7']);
  assert.deepEqual(S.reachedItems(3, {}, { '3.1': 'Y', '3.3': 'Y', '3.4': 'Y', '3.5': 'Y' }), ['3.1', '3.3', '3.4', '3.5', '3.6', '3.7']);
});
test('domain 5: missing-data branches', () => {
  assert.deepEqual(S.reachedItems(5, {}, { '5.1': 'Y', '5.2': 'Y', '5.3': 'Y' }), ['5.1', '5.2', '5.3']);
  assert.deepEqual(S.reachedItems(5, {}, { '5.1': 'N', '5.2': 'Y', '5.3': 'Y', '5.4': 'N', '5.7': 'Y' }), ['5.1', '5.2', '5.3', '5.4', '5.7', '5.8', '5.10']);
  assert.deepEqual(S.reachedItems(5, {}, { '5.1': 'NI', '5.2': 'Y', '5.3': 'Y', '5.4': 'Y', '5.5': 'N' }), ['5.1', '5.2', '5.3', '5.4', '5.5', '5.6', '5.10']);
});
test('domains 4, 6, 7', () => {
  assert.deepEqual(S.reachedItems(4, {}, { '4.1': 'N' }), ['4.1']);
  assert.deepEqual(S.reachedItems(4, {}, { '4.1': 'PY' }), ['4.1', '4.2']);
  assert.deepEqual(S.reachedItems(6, {}, { '6.2': 'N' }), ['6.1', '6.2']);
  assert.deepEqual(S.reachedItems(6, {}, { '6.2': 'NI' }), ['6.1', '6.2', '6.3']);
  assert.deepEqual(S.reachedItems(7, {}, { '7.1': 'Y' }), ['7.1', '7.3', '7.4', '7.5']);
  assert.deepEqual(S.reachedItems(7, {}, { '7.1': 'N' }), ['7.1', '7.2', '7.3', '7.4', '7.5']);
});
test('item counts equal the template (D1 a:4 b:5, D2 4, D3 7, D4 2, D5 10, D6 3, D7 5) and judgement levels', () => {
  assert.equal(S.domainItems(1, { C5: 'N' }).length, 4); assert.equal(S.domainItems(1, { C5: 'Y', C6: 'N', C7: 'Y', C8: 'Y' }).length, 5);
  assert.equal(S.domainItems(2, { C5: 'N' }).length, 4);
  assert.deepEqual([3, 4, 5, 6, 7].map(d => S.domainItems(d, {}).length), [7, 2, 10, 3, 5]);
  assert.deepEqual(S.LEVELS, ['Low risk', 'Some concerns', 'High risk', 'Very high risk']);
});

test('answers left over on skipped items drive nothing', () => {
  assert.equal(S.triageVeryHigh({ B1: 'Y', B2: 'Y', B3: 'N', B4: 'N' }), false);
  assert.equal(S.d1Variant({ C5: 'N', C7: 'Y', C8: 'Y' }), 'a');
  assert.equal(S.d2Variant({ C5: 'Y', C6: 'Y', C7: 'Y' }), 'b');
  const stale = { '5.1': 'Y', '5.2': 'Y', '5.3': 'Y', '5.4': 'N', '5.7': 'N' };
  assert.deepEqual(S.reachedItems(5, {}, stale), ['5.1', '5.2', '5.3']);
  assert.deepEqual(S.reachedItems(3, {}, { '3.1': 'Y', '3.2': 'N', '3.3': 'N' }), ['3.1', '3.3']);
});
