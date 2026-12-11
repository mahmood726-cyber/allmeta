'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('./fixtures/parity-b2-oracle.json'),P=require('../parity-b2.js');
// Metric abs(app-R)/max(1,abs(R)) <= 1e-6: closed-form response residuals,
// using the R fitted coefficient as input, not claiming a new iterative fit.
let max=0;
test('response residuals match residuals.rma(type="response") for supplied fitted intercept',()=>{
 for(const c of R.cases.filter(c=>!c.error)){
  const x=P.responseResiduals(P.studyEffects(c.rows,c.add,c.to),c.theta).filter(r=>!r.status.startsWith('excluded'));
  assert.equal(x.length,c.residuals.length);
  x.forEach((r,i)=>{const b=c.residuals[i];if(b===null){assert.equal(r.residual,null);return;}
   const d=Math.abs(r.residual-b)/Math.max(1,Math.abs(b));max=Math.max(max,d);assert.ok(Number.isFinite(r.residual)&&d<=1e-6);
  });
 }
 assert.throws(()=>P.responseResiduals([],NaN),/Pooled log OR.*NaN/);
});
process.on('exit',()=>console.log('max relative difference:',max));
