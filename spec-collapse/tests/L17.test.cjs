const {test}=require('node:test'), assert=require('node:assert/strict');
require('../../shared/ma-core.js'); const sc=require('../../shared/spec-collapse.js');
test('L17: positive-weight t components with df <= 2 have infinite variance',()=>{
 const s=[{theta:0,var:1,k:3},{theta:1,var:2,k:8}];
 const r=sc.weightedLikelihood(s); assert.equal(r.within,Infinity); assert.equal(r.var,Infinity);
 assert.ok(Number.isFinite(r.ciLo)&&Number.isFinite(r.ciHi));
 const z=sc.weightedLikelihood(s,.95,[0,1]); assert.equal(z.within,2*7/5); assert.ok(Number.isFinite(z.var));
});
