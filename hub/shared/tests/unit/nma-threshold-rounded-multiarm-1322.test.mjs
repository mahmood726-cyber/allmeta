import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)('../../../../nma/threshold.js');
test('a 3-arm study with effects rounded to 3 dp is accepted', () => {
  const p = T.parse('study,treat1,treat2,TE,seTE\nS1,B,A,0.3333,0.2\nS1,C,A,0.7777,0.2\nS1,C,B,0.4444,0.2\nS2,B,A,0.4,0.1\nS3,C,A,0.8,0.1');
  assert.doesNotThrow(() => T.analyse(p.rows, { reference: 'A' }));
});
