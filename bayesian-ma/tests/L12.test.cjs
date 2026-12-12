const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('tiny axes stay bounded and small normal interval mass survives cancellation',()=>{
 const h=load(); assert.ok(h.api.niceTicks(-1e-12,1e-12,6).length<=20);
 const r=h.c.__almBayesMA([{est:-10,se:1}],{mu0:-10,tau0:1,tau2:0,rope:.1});
 assert.ok(r.pInside>0); assert.ok(r.pInside<1e-40);
});
