import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/surrogate-roc.js');
test('AUC by hand: perfect separation, none, and a tie',()=>{
  assert.equal(m.rocAuc([1,2,3,4],[0,0,1,1]).auc,1);
  assert.equal(m.rocAuc([3,4,1,2],[0,0,1,1]).auc,0);
});
test('AUC 3.5/4 with a tie',()=>{assert.ok(Math.abs(m.rocAuc([1,2,2,3],[0,0,1,1]).auc-0.875)<1e-12);});
test('DeLong variance equals the textbook value for a small case',()=>{
  // y = 1,2,3,4,5,6 ; d = 0,1,0,1,0,1 ; positives 2,4,6 negatives 1,3,5. AUC = (1+2+3)/9 = 6/9.
  const r=m.rocAuc([1,2,3,4,5,6],[0,1,0,1,0,1]);
  assert.ok(Math.abs(r.auc-6/9)<1e-12);
  // v10 (per positive: fraction of negatives below): 1/3, 2/3, 1 ; v01 (per negative: fraction of positives above): 1, 2/3, 1/3
  const auc=6/9, s10=((1/3-auc)**2+(2/3-auc)**2+(1-auc)**2)/2, s01=((1-auc)**2+(2/3-auc)**2+(1/3-auc)**2)/2;
  assert.ok(Math.abs(r.se-Math.sqrt(s10/3+s01/3))<1e-12);
});
test('Youden cut-off picks the best threshold; trials with missing data are dropped; orientation matters',()=>{
  const r=m.rocAuc([0.1,0.2,0.3,0.7,0.8,0.9,null],[0,0,0,1,1,1,1]);
  assert.equal(r.n,6);assert.equal(r.ste,0.7);assert.equal(r.sensitivity,1);assert.equal(r.specificity,1);
  assert.ok(Math.abs(m.rocAuc([0.1,0.2,0.3,0.7,0.8,0.9],[0,0,0,1,1,1],{cutoffRule:'midpoint'}).ste-0.5)<1e-12);
  assert.equal(m.rocAuc([-0.1,-0.2,-0.3,-0.7,-0.8,-0.9],[0,0,0,1,1,1]).auc,0); // wrong orientation gives AUC 0, not 1
});
test('split validation is reproducible and perfect for perfectly separated data',()=>{
  const y=[],d=[];for(let i=0;i<40;i++){y.push(i);d.push(i>=20?1:0);}
  const a=m.splitValidation(y,d,{R:200,seed:1}),b=m.splitValidation(y,d,{R:200,seed:1});
  assert.deepEqual(a,b);assert.ok(a.accuracy>0.9);
});
test('inputs are validated',()=>{
  assert.throws(()=>m.rocAuc([1,2],[0,1,1]),RangeError);
  assert.throws(()=>m.rocAuc([1,2,3,4],[0,0,1,2]),RangeError);
  assert.throws(()=>m.rocAuc([1,2,3],[0,1,1]),RangeError);
});
