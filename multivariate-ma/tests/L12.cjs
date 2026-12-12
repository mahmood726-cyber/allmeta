const {test}=require('node:test'), assert=require('node:assert/strict');
const E=require('../../shared/multivariate-ma.js');
test('L12 extreme finite effects cannot return non-finite fitted arrays',()=>{
 assert.throws(()=>E.fit([1e200,-1e200,0].map(y=>({y:[y,y],S:[[1,0],[0,1]]}))),/finite results/);
});
// The overflowing-quotient guard keeps its existing contract (hub/shared/tests/unit/p18-extreme-z.test.mjs):
// an unrepresentable Wald statistic throws rather than returning a statistic (lane p30take review).
test('L12 unrepresentable Wald statistic is not returned as a statistic',()=>{
 assert.throws(()=>E.zTest(1e308,1e-308),/invalid chi-square argument/);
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
