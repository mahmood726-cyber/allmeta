const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js'); const {read,example}=require('./helpers.cjs');
test('F10: disclose cutoff units and extrapolation without redefining the crossing',()=>{
 const h=read('surrogate-validation/index.html');assert.match(h,/absolute slope.*1e-12/);assert.match(h,/unit-dependent/);assert.match(h,/outside the observed surrogate range/);
});
