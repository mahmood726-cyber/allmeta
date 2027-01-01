import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const G=createRequire(import.meta.url)('../../../../shared/gsdesign.js');

test('PD3 gsdesign: a one-look fixed design has unit inflation at non-unit sample size', () => {
  for (const nFix of [10,100]) {
    const d=G.design({k:1,nFix,alpha:0.025,beta:0.1});
    assert.ok(Math.abs(d.nI[0]-nFix)<1e-6);
    assert.ok(Math.abs(d.inflation-1)<1e-6);
  }
});

test('PD3 gsdesign: equality stops a replayed trial and expected subjects retain their fractional mean', () => {
  // Two artificial trials: one stops at N=2 exactly on the bound, one continues to N=5.
  // The arithmetic mean is 3.5 subjects; this is an expectation, not an integer recruitment target.
  const r=G.replayMeans({kMax:2,informationRates:[0.4,1],criticalValues:[2,2],method:'groupSequential'},
    {plannedSubjects:[2,5],stDev:1},0,[[2],[0,0]]);
  assert.equal(r.rows[0].length,1);
  assert.equal(r.rows[0][0].reject,true);
  assert.equal(r.rows[1].length,2);
  assert.equal(r.summary.expectedNumberOfSubjects,3.5);
  assert.deepEqual(r.summary.rejectPerStage,[0.5,0]);
});
