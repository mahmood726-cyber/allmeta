const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('only scenario-required quantiles are enabled; switching preserves values',()=>{
 const p=page();
 for(const scenario of ['C2','C3','C1']) {
  p.set({scenario});
  for(const key of ['a','q1','m','q3','b']) {
   const unused=scenario==='C2'?['q1','q3']:scenario==='C3'?['a','b']:[];
   assert.equal(p.document.getElementById(key).disabled,unused.includes(key),scenario+' '+key);
  }
 }
 assert.equal(p.document.getElementById('q1').value,'3.5');
});
