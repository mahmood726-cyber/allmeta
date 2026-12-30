import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const E=createRequire(import.meta.url)('../../../../shared/exact-optimal.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} versus ${b}`);
test('PD4 exact: shifted asymmetric support gives analytic MLE, confidence distribution and both p-values',()=>{
  // At OR=1, S=3,4,5 has weights 10,10,1; observed S=4. At ratio r the weights are 10,10r,r^2.
  const rows=[{x:4,n:5,y:1,m:2}],r=E.fit(rows);
  assert.equal(r.min,3);assert.equal(r.max,5);near(r.mle,Math.log(10)/2);
  near(E.cdf(rows,0),2/7);near(r.p,4/7);assert.equal(r.strict.p,1);
  const augmented=E.fit([...rows,{x:0,n:9,y:0,m:5}]);assert.equal(augmented.used,1);assert.equal(augmented.dropped,1);
});
test('PD4 exact: separated lower and upper conditional MLEs have the correct infinite sign',()=>{
  assert.equal(E.fit([{x:0,n:4,y:1,m:5}]).mle,-Infinity);
  assert.equal(E.fit([{x:1,n:4,y:0,m:5}]).mle,Infinity);
});
test('PD4 exact: normalization keeps many symmetric conditional convolutions finite',()=>{
  // Artificial repeated tables. Every component is symmetric around 1, so the mid confidence CDF at the sum is 1/2.
  const rows=Array.from({length:1800},()=>({x:1,n:2,y:1,m:2}));
  near(E.cdf(rows,0,'OR'),0.5);
});
