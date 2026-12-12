'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {page}=require('./lane-harness.cjs');
test('L28 required missing metrics cannot turn a partial comparison into PASS',()=>{
 const w=page().sandbox._webrInternals, tol={pooled:0.001,se:0.001};
 for(const bad of [null,undefined,NaN,Infinity,'',false]) {
  const rs=w.compareResults({pooled:0.42,se:bad},{pooled:0.42,se:0.11},tol,null);
  assert.equal(rs.find(r=>r.label==='se').pass,false,'missing JS se was not a failure: '+String(bad));
  const html=w.renderTierResults('test',[{scenario:{label:'partial'},status:'ok',rows:rs}]);
  assert.match(html,/0\/1 FAIL/);
  const rr=w.compareResults({pooled:0.42,se:0.11},{pooled:0.42,se:bad},tol,null);
  assert.equal(rr.find(r=>r.label==='se').pass,false,'missing R se was not a failure');
 }
 assert.ok(w.compareResults(null,{pooled:0.42,se:0.11},tol,null).every(r=>r.pass===null),'genuine R-only result stays unchecked');
 // All-nonfinite scenarios remain NOT CHECKED under the existing contract.
 assert.ok(w.compareResults({pooled:NaN,se:NaN},{pooled:0.42,se:0.11},tol,null).every(r=>r.pass===null));
 assert.ok(w.compareResults({pooled:0.42,se:0.11},{pooled:0.42,se:0.11},tol,null).every(r=>r.pass===true));
});
