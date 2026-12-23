'use strict';
const {test}=require('node:test'); const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
test('L10 refuses zero study variance, and pools small positive variances unaltered (no unit-dependent floor)',()=>{
 const p=page();
 const d0=rows().map((r,i)=>({...r,event:r.treatment}));
 const o0=p.analyse(d0,'continuous'); assert.equal(o0.results,null,'accepted zero variance');
 assert.ok(o0.notes.some(n=>/variance/.test(n[0])&&/A/.test(n[0])));
 // a positive variance of any size is data: event = s*(i%7) + treatment gives, per study, MD = 1 + s*MD0 and
 // variance s^2*var0 (MD0, var0 from event = i%7). It was refused below an absolute 1e-10 (s = 1e-6: var ~1e-12).
 const ref=p.analyse(rows().map((r,i)=>({...r,event:i%7})),'continuous').results;
 for(const s of [1e-6,1e-9]) {
  const o=p.analyse(rows().map((r,i)=>({...r,event:s*(i%7)+r.treatment})),'continuous');
  assert.ok(o.results,'refused scale '+s+': '+JSON.stringify(o.notes).slice(0,200));
  o.results.studies.forEach((st,j)=>{
   const e=1+s*ref.studies[j].effect, v=s*s*ref.studies[j].variance;
   assert.ok(Math.abs(st.effect-e)<=1e-9*Math.abs(e),'effect '+j+' scale '+s+': '+st.effect+' vs '+e);
   assert.ok(Math.abs(st.variance-v)<=1e-6*v,'variance '+j+' scale '+s+': '+st.variance+' vs '+v);
  });
 }
 const d=rows().map((r,i)=>({...r,event:i%7+r.treatment})); assert.ok(p.analyse(d,'continuous').results);
 // Inject an estimator failure to exercise nonfinite results without changing patient data.
 p.run('var __estimate = ipdStudyEstimate; ipdStudyEstimate = () => ({effect:NaN,variance:Infinity,se:Infinity});');
 assert.equal(p.analyse(d,'continuous').results,null);
 p.run('ipdStudyEstimate = __estimate;');
});
