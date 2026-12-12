const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b1.js');
const F=require('./fixtures/parity-oracle.json');
function close(a,b) { const d=Math.abs(a-b)/Math.max(Math.abs(b),1e-300); assert.ok(d<=1e-6, `${a} vs ${b}; relative difference ${d}`); return d; }
function rows(c) {return c.y.map((est,i)=>({label:'row '+(i+1),est,se:c.se[i]}));}
function opts(c) {return {tau:c.tau,flat:c.flat,mu0:c.mu0,priorSD:c.priorSD};}

test('pooled UISD matches uisd, fractional sample sizes accepted and invalid row named',()=>{
 for(const c of F.cases) close(P.uisd(c.n,c.se),c.uisd);
 assert.equal(F.validation.fractionalN.accepted,true);
 assert.throws(()=>P.uisd([10,0],[.1,.2]),/Row 2.*n = 0/);
 assert.throws(()=>P.uisd([10,-1],[.1,.2]),/Row 2.*n = -1/);
 assert.throws(()=>P.uisd([10,2],[.1,0]),/Row 2.*SE = 0/);
 assert.throws(()=>P.uisd([10],[.1,.2]),/length/);
 assert.equal(P.uisd([10,2],[.1,-.2]),P.uisd([10,2],[.1,.2]));
});
