// Spelling variants of one group name are one group, and "NA" is no value; both are said.
import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const plan = require('../../../../shared/analysis-plan.js');

test('case and spacing variants merge under the commonest spelling', () => {
  const r = plan.u.labels(['raw', 'Raw ', 'RAW', 'raw', 'smoked  fish', 'smoked fish', '']);
  assert.deepStrictEqual(r.of, ['raw', 'raw', 'raw', 'raw', 'smoked fish', 'smoked fish', null]);
  assert.strictEqual(r.notes.length, 1);
  assert.match(r.notes[0], /Read as one group, "raw": "raw", "Raw", "RAW"/);
});

test('"NA" and "N/A" are no value and the reader is told', () => {
  const r = plan.u.labels(['low', 'NA', 'n/a', 'high']);
  assert.deepStrictEqual(r.of, ['low', null, null, 'high']);
  assert.match(r.notes[0], /"NA" in 2 cells is read as no value/);
});

test('a label typed in two Unicode forms is one group', () => {
  const r = plan.u.labels(['Caf\u00e9', 'Cafe\u0301', 'Caf\u00e9']);
  assert.deepStrictEqual(r.of, ['Caf\u00e9', 'Caf\u00e9', 'Caf\u00e9']);
});
