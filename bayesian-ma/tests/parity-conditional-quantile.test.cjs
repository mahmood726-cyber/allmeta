const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b1.js');
const F=require('./fixtures/parity-oracle.json');
function close(a,b) { const d=Math.abs(a-b)/Math.max(Math.abs(b),1e-300); assert.ok(d<=1e-6, `${a} vs ${b}; relative difference ${d}`); return d; }
function rows(c) {return c.y.map((est,i)=>({label:'row '+(i+1),est,se:c.se[i]}));}
function opts(c) {return {tau:c.tau,flat:c.flat,mu0:c.mu0,priorSD:c.priorSD};}

test('arbitrary conditional quantiles including endpoints and tails match qnorm',()=>{
 for(const c of F.cases) c.probabilities.forEach((p,i)=>{
 const actual=P.quantile(P.posterior(rows(c),opts(c)),p), expected=c.quantiles[i]==='Inf'?Infinity:c.quantiles[i]==='-Inf'?-Infinity:Number(c.quantiles[i]);
 if(Number.isFinite(expected)) close(actual,expected); else assert.equal(actual,expected);
 });
 assert.throws(()=>P.quantile({mean:0,sd:1},-1),/probability = -1/);
});
