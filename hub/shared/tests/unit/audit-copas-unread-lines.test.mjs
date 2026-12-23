// Audit L1: the Copas page dropped unreadable pasted rows with no message (12 lines -> k = 11) and read the
// decimal-comma line "0,123 0,456" as effect 0, SE 123 silently. scanLines names both (parse() is unchanged).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const I = require('../../../../shared/copas-input.js');
test('unreadable rows are named by line number', () => {
  const s = I.scanLines('0.2, 0.1\noops, x\n# note\n\n0.3, -0.1\n0.4, 0.2, label');
  assert.deepEqual(s.unread, [2, 5]);
  assert.equal(s.used, 2);
});
test('decimal-comma rows are flagged', () => {
  const s = I.scanLines('0,123 0,456\n0.123, 0.456\n0,5;0,2');
  assert.deepEqual(s.decimalComma, [1, 3]);
});
test('clean input reports nothing', () => {
  const s = I.scanLines('0.2, 0.1\n-0.3 0.2 Smith 2020\n0.5,0.3');
  assert.deepEqual([s.unread, s.decimalComma, s.used], [[], [], 3]);
});
