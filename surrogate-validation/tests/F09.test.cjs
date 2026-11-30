const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js'); const {read,example}=require('./helpers.cjs');
test('F09: association has no clinical cutoff or unsupported slope-stability claim',()=>{
 for(const sign of [-1,1]) { const r=S.analyze({pairs:[1,2,3,4,5].map(s=>({s,f:sign*s,seF:.1}))});
  assert.doesNotMatch(r.verdict,/reasonable trial-level|weak\/uncertain|reliably predict/); assert.match(r.verdict,/association.*clinical/i); assert.match(r.verdict,/R\u00b2/);
  assert.ok(r.verdict.includes('signed slope = '+r.slope.toFixed(3)));
  assert.ok(r.verdict.includes('Pearson r = '+r.pearson.toFixed(2)));
 }
 const h=read('surrogate-validation/index.html');assert.match(h,/does not test slope stability/);assert.match(h,/three trials.*two-point/);
 assert.doesNotMatch(h,/r\.r2_adj >= 0\.7/);
});

test('F09: withheld example still reports signed association',()=>{
 const r=S.analyze({pairs:example()}); assert.equal(r.r2_adj,null);
 assert.ok(r.verdict.includes('signed slope = '+r.slope.toFixed(3)));
 assert.ok(r.verdict.includes('Pearson r = '+r.pearson.toFixed(2)));
});
