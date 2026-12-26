const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b1.js');
const F=require('./fixtures/parity-oracle.json');
function close(a,b) { const d=Math.abs(a-b)/Math.max(Math.abs(b),1e-300); assert.ok(d<=1e-6, `${a} vs ${b}; relative difference ${d}`); return d; }
function rows(c) {return c.y.map((est,i)=>({label:'row '+(i+1),est,se:c.se[i]}));}
function opts(c) {return {tau:c.tau,flat:c.flat,mu0:c.mu0,priorSD:c.priorSD};}

test('conditional SD displayed and matches cond.moment',()=>{
 for(const c of F.cases) {const post=P.posterior(rows(c),opts(c));close(P.posteriorSD(post),c.sd);
 assert.ok(P.features.some(f=>f.render({post,get:()=>({value:.95})}).includes('Conditional posterior SD')));}
});
