const {test}=require('node:test'), assert=require('node:assert/strict');
const S=require('../../shared/nma-survival-nph.js');
test('omitted arm is named with its study, interval and treatment while usable contrasts are preserved',()=>{
  // Same synthetic rows as omission-default.R. The advantage is an omission diagnostic,
  // not a different estimator or a claim about all R workflows.
  const rows=[['lonely','A',20],['trial1','B',20],['trial1','C',10],['trial2','B',22],['trial2','C',12]]
    .map(([study,treatment,events])=>({study,treatment,events,interval:'1',ptime:100}));
  const result=S.fit(rows), clean=S.fit(rows.slice(1));
  assert.match(result.warnings.join('\n'),/study lonely, interval 1: single arm A omitted/);
  assert.deepEqual(result.intervals,clean.intervals);
  assert.deepEqual(result.pooled,clean.pooled);
});
