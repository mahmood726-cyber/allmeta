'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('./fixtures/parity-b2-oracle.json'),P=require('../parity-b2.js');
// Metric abs(app-R)/max(1,abs(R)) <= 1e-6 (closed form).
let max=0;
test('all four policies match rma.glmm(to) across correction amounts and zero patterns',()=>{
 for(const c of R.cases){
  if(c.error){assert.throws(()=>P.studyEffects(c.rows,c.add,c.to),/Correction amount.*no usable/);continue;}
  const x=P.studyEffects(c.rows,c.add,c.to);
  x.forEach((r,i)=>{for(const key of ['yi','vi']){
   const b=c[key][i];if(b===null){assert.equal(r[key],null);continue;}
   const d=Math.abs(r[key]-b)/Math.max(1,Math.abs(b));max=Math.max(max,d);assert.ok(Number.isFinite(r[key])&&d<=1e-6,`${c.dataset}/${c.add}/${c.to}/${i}/${key}: ${r[key]} vs ${b}`);
  }});
 }
 for(const to of ['bogus',''])assert.throws(()=>P.studyEffects(R.cases[0].rows,.5,to),new RegExp('invalid value '+to));
 assert.ok(R.invalidPolicies.every(s=>s!=='accepted'));
});
process.on('exit',()=>console.log('max relative difference:',max));
