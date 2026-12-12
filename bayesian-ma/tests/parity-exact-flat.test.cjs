const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b1.js');
const F=require('./fixtures/parity-oracle.json');
function close(a,b) { const d=Math.abs(a-b)/Math.max(Math.abs(b),1e-300); assert.ok(d<=1e-6, `${a} vs ${b}; relative difference ${d}`); return d; }
function rows(c) {return c.y.map((est,i)=>({label:'row '+(i+1),est,se:c.se[i]}));}
function opts(c) {return {tau:c.tau,flat:c.flat,mu0:c.mu0,priorSD:c.priorSD};}

test('flat and normal conditional moments match bayesmeta 3.5',()=>{
 assert.equal(F.versions.bayesmeta,'3.5');
 for(const c of F.cases) close(P.posterior(rows(c),opts(c)).mean,c.mean);
 assert.throws(()=>P.posterior([{label:'bad',est:1,se:0}],{flat:true,tau:0}),/Row 1.*bad.*SE.*0/);
 assert.throws(()=>P.posterior([{label:'bad',est:1,se:-1}],{flat:true,tau:0}),/Row 1/);
 assert.equal(F.validation.zeroSE.accepted,false); assert.equal(F.validation.negativeSE.accepted,false);
});
