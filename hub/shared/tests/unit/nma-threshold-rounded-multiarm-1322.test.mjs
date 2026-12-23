import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)('../../../../nma/threshold.js');
const run = (c) => T.analyse(T.parse('study,treat1,treat2,TE,seTE\nS1,B,A,0.333,0.2\nS1,C,A,0.778,0.2\nS1,C,B,' + c + ',0.2\nS2,B,A,0.4,0.1\nS3,C,A,0.8,0.1').rows, { reference: 'A' });
test('3-arm study rounded to 3 dp (mismatch 0.001, far below the SE) is accepted', () => {
  assert.doesNotThrow(() => run('0.444'));
});
test('a mismatch of a large fraction of the SE is still refused', () => {
  assert.throws(() => run('0.5'), /not consistent/);
});
test('small SEs: 0.9 SE inconsistency is refused', () => {
  const rows = T.parse('study,treat1,treat2,TE,seTE\nS1,B,A,0.5,0.001\nS1,C,A,1.0009,0.001\nS1,C,B,0.5,0.001\nS2,B,A,0.5,0.1\nS3,C,A,1,0.1').rows;
  assert.throws(() => T.analyse(rows, { reference: 'A' }), /not consistent/);
});
