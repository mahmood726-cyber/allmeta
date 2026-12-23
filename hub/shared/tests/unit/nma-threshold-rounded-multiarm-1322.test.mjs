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
test('4-arm study with SEs rounded to 3 dp is accepted; a 20% SE mismatch is refused', () => {
  const mk = (cb) => 'study,treat1,treat2,TE,seTE\nS1,B,A,0,0.158\nS1,C,A,0,0.173\nS1,D,A,0,0.2\nS1,C,B,0,' + cb + '\nS1,D,B,0,0.212\nS1,D,C,0,0.224\nS2,B,A,0.1,0.1\nS3,C,A,0.1,0.1\nS4,D,A,0.1,0.1';
  assert.doesNotThrow(() => T.analyse(T.parse(mk('0.187')).rows, { reference: 'A' }));
  assert.throws(() => T.analyse(T.parse(mk('0.25')).rows, { reference: 'A' }), /not consistent/);
});
test('2 dp 3-arm study at SE 1 is accepted', () => {
  const rows = T.parse('study,treat1,treat2,TE,seTE\nS1,B,A,0.33,1\nS1,C,A,0.78,1\nS1,C,B,0.44,1\nS2,B,A,0.4,0.5\nS3,C,A,0.8,0.5').rows;
  assert.doesNotThrow(() => T.analyse(rows, { reference: 'A' }));
});
test('acceptance does not depend on the reference treatment; unbalanced SEs refused', () => {
  const t = 'study,treat1,treat2,TE,seTE\nS1,B,A,-0.3585,0.3539\nS1,C,A,-0.6871,0.3713\nS1,C,B,-0.309,0.4018\nX1,B,A,0.1,0.15\nX2,C,A,0.2,0.15';
  const r = (ref) => { try { T.analyse(T.parse(t).rows, { reference: ref }); return 'ok'; } catch (e) { return 'refused'; } };
  assert.equal(r('A'), r('B'));
  const u = 'study,treat1,treat2,TE,seTE\nS1,B,A,0.549,0.02\nS1,C,A,1.0,1.0001\nS1,C,B,0.5,1.0001\nS2,B,A,0.4,0.1\nS3,C,A,0.8,0.1';
  assert.throws(() => T.analyse(T.parse(u).rows, { reference: 'A' }), /not consistent/);
});
test('4-arm acceptance does not depend on the reference (all triples checked)', () => {
  const t = 'study,treat1,treat2,TE,seTE\nS1,B,A,0.24421,0.81028\nS1,C,A,0.82225,0.73494\nS1,D,A,0.02528,0.78057\nS1,C,B,0.57964,0.84170\nS1,D,B,-0.20384,0.88183\nS1,D,C,-0.82698,0.81314\nX,B,A,0.1,0.2\nY,C,A,0.1,0.2\nZ,D,A,0.1,0.2';
  const out = ['A', 'B', 'C', 'D'].map(r => { try { T.analyse(T.parse(t).rows, { reference: r }); return 'ok'; } catch (e) { return 'refused'; } });
  assert.equal(new Set(out).size, 1);
});
