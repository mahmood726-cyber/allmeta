const {test}=require('node:test'),assert=require('node:assert/strict');
require('../../shared/ma-core.js');require('../../shared/fragility.js');require('../parity-engine.js');
test('R accepted and refused option values retain their semantics',()=>{
 const engine=require('../parity-b2.js'),fixture=require('./fixtures/b2-validation.json');
 for(const c of fixture.cases) {
  if(c.error)assert.throws(()=>engine.calculate(c.studies,c.options),new RegExp(Object.keys(c.options)[0]+':'));
  else {
   const r=engine.calculate(c.studies,c.options);assert.equal(r.FI,c.FI,c.id);
   // |app-R|/max(1,|R|) <= 1e-6.
   assert.ok(Math.abs(r.pooled.pval-c.pval)/Math.max(1,Math.abs(c.pval))<=1e-6,c.id);
  }
 }
});
