import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)('../../../../nma/threshold.js');
test('1e999 is rejected by line, not parsed as Infinity', () => {
  const p = T.parse('study,treat1,treat2,TE,seTE\nS1,A,B,1e999,0.1\nS2,A,B,0.2,0.1');
  assert.equal(p.rows.length, 1);
  assert.equal(p.rejected.length, 1);
  assert.equal(p.rejected[0].line, 2);
});
