'use strict';
const {test}=require('node:test'); const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
test('L10 refuses zero and sub-floor study variance instead of pooling altered weights',()=>{
 const p=page();
 for(const scale of [0,1e-6]) {
  const d=rows().map((r,i)=>({...r,event:scale*(i%7)+r.treatment}));
  const o=p.analyse(d,'continuous'); assert.equal(o.results,null,'accepted scale '+scale);
  assert.ok(o.notes.some(n=>/variance/.test(n[0])&&/A/.test(n[0])));
 }
 const d=rows().map((r,i)=>({...r,event:i%7+r.treatment})); assert.ok(p.analyse(d,'continuous').results);
 // Inject an estimator failure to exercise nonfinite results without changing patient data.
 p.run('var __estimate = ipdStudyEstimate; ipdStudyEstimate = () => ({effect:NaN,variance:Infinity,se:Infinity});');
 assert.equal(p.analyse(d,'continuous').results,null);
 p.run('ipdStudyEstimate = __estimate;');
});
