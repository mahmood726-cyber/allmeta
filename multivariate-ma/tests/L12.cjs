const {test}=require('node:test'), assert=require('node:assert/strict');
const E=require('../../shared/multivariate-ma.js');
test('L12 extreme finite effects cannot return non-finite fitted arrays',()=>{
 assert.throws(()=>E.fit([1e200,-1e200,0].map(y=>({y:[y,y],S:[[1,0],[0,1]]}))),/finite results/);
});
test('L12 unrepresentable Wald statistic is an explicit refusal',()=>{
 const r=E.zTest(1e308,1e-308); assert.equal(r.status,'refused'); assert.match(r.reason,/overflow/);
 assert.equal(E.zTest(1e200,1).p,0);
});
test('L12 a refused Wald test cannot be described as significant in generated text',()=>{
 const {w}=require('./page-harness.cjs').page();
 const s=w.AlmMvPlusUI.state();
 const r={...s.res,tests:[{z:null,p:null,reason:'overflow'},{z:null,p:null,reason:'overflow'}]};
 const text=w.AlmMvPlus.texts(s.parsed,r,null).results;
 assert.doesNotMatch(text,/p < 0\.0001/);
 assert.equal((text.match(/p = \u2014/g)||[]).length,2);
});
