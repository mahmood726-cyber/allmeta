import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),H=require('../../../../p-curve/hmp.js');
const ref=require('../../../../validation/hmp/reference.json');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} versus ${b}`);
test('PD4 HMP: two-test arbitrary correction, threshold, largest share and significance contact are consistent',()=>{
  const r=H.fit([0.01,0.05]);assert.equal(r.k,2);assert.equal(r.aK,2);
  near(r.hmp,1/60);near(r.pArbitrary,1/30);near(r.thresholds.arbitrary,0.025);
  near(r.topShare,5/6);assert.equal(r.allSignificant,false);
  assert.equal(H.fit([0.01,0.049]).allSignificant,true);
});
test('PD4 HMP: fitted Landau output uses exactly the supplied test count and matches the archived tail',()=>{
  const expected=ref.landau.find(q=>q.L===5 && q.h===0.05);assert.ok(expected);
  const r=H.fit(Array(5).fill(0.05));near(r.pLandau,expected.p);
});
test('PD4 HMP: alpha one-half and exactly 1000 inputs are accepted; Fisher of all ones is one',()=>{
  const boundary=H.fit([0.01,0.05],null,{alpha:0.5});assert.equal(boundary.alpha,0.5);near(boundary.thresholds.arbitrary,0.25);
  const many=H.fit(Array(1000).fill(1));assert.equal(many.k,1000);assert.equal(many.pFisher,1);assert.equal(many.pExact,1);
});
test('PD4 HMP: single uniform tail and centered complementary Cauchy scores keep their null values',()=>{
  for(const h of [0.01,0.2,0.8]){const r=H.exactTail(h,[1]);assert.equal(r.p,h);assert.equal(r.error,0);}
  assert.equal(H.cauchy([0.25,0.75],[0.5,0.5]),0.5);
});
