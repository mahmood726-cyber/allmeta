const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b1.js');
const F=require('./fixtures/parity-oracle.json');
function close(a,b) { const d=Math.abs(a-b)/Math.max(Math.abs(b),1e-300); assert.ok(d<=1e-6, `${a} vs ${b}; relative difference ${d}`); return d; }
function rows(c) {return c.y.map((est,i)=>({label:'row '+(i+1),est,se:c.se[i]}));}
function opts(c) {return {tau:c.tau,flat:c.flat,mu0:c.mu0,priorSD:c.priorSD};}

test('individual UISDs match uisd(individual=TRUE)',()=>{
 for(const c of F.cases) P.individualUISD(c.n,c.se).forEach((v,i)=>close(v,c.individual[i]));
 assert.throws(()=>P.individualUISD([0],[.1]),/Row 1.*n = 0/);
 assert.deepEqual(P.individualUISD([4],[-.5]),[1]);
});
