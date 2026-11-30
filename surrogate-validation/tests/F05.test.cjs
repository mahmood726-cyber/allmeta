const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js');
test('F05: weighted regression remains accurate after a large predictor translation', ()=>{
 const s=[0,1,2,3,4], f=s.map(x=>2+3*x),w=s.map(()=>1);
 const fit=S._wls(s.map(x=>x+1e9),f,w);assert.ok(fit,'nonconstant predictor must fit');
 assert.ok(Math.abs(fit.b-3)<1e-6);assert.ok(Math.abs(fit.a-(2-3e9))<1e-6);
});

test('F05: weighted residuals remain stable for translated noisy data',()=>{
 const s=[0,1,2,3,4],f=[2,4,9,10,15],w=[1,2,4,2,1];
 const base=S._wls(s,f,w),shift=S._wls(s.map(x=>x+1e9),f,w);
 assert.ok(shift);assert.ok(Math.abs(shift.b-base.b)<1e-6);
 assert.ok(Math.abs(shift.wrss-base.wrss)<1e-6);
 assert.ok(Math.abs(shift.cov[1][1]-base.cov[1][1])<1e-6);
});
