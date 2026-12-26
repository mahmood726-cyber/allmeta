'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('./fixtures/parity-b2-oracle.json');
const P=require(process.env.P30_B2_MUTANT||'../parity-b2.js');
// Metric abs(app-R)/max(1,abs(R)) <= 1e-6, closed form.
let max=0;
function near(a,b){if(b===null){assert.equal(a,null);return;}const d=Math.abs(a-b)/Math.max(1,Math.abs(b));max=Math.max(max,d);assert.ok(Number.isFinite(a)&&d<=1e-6,`${a} vs ${b}`);}
test('correction amount matches rma.glmm(add), including zero and negative corrections',()=>{
 for(const c of R.cases.filter(c=>c.to==='only0')){
  if(c.error){assert.throws(()=>P.studyEffects(c.rows,c.add,c.to),/Correction amount.*no usable/);continue;}
  const before=JSON.stringify(c.rows),x=P.studyEffects(c.rows,c.add,'only0');
  x.forEach((r,i)=>{near(r.yi,c.yi[i]);near(r.vi,c.vi[i]);});
  assert.equal(JSON.stringify(c.rows),before);
 }
});
process.on('exit',()=>console.log('max relative difference:',max));
