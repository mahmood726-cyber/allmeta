const {test}=require('node:test');const assert=require('node:assert/strict');
const P=require('../parity-b2.js'),F=require('./fixtures/parity-b2-oracle.json');
const rows=c=>c.y.map((est,i)=>({est,se:c.se[i]}));
// Metric: |app - R| / max(1, |R|); closed form 1e-6, iterative EB 1e-4.
function near(a,b,tol=1e-6){assert.ok(Number.isFinite(a)&&Math.abs(a-b)/Math.max(1,Math.abs(b))<=tol,`${a} versus ${b}`);}
test('sensitivity agrees with pinned R oracle',()=>{assert.equal(F.versions.bayesmeta,'3.5');assert.equal(F.versions.metafor,'5.2.1');for(const c of F.cases){const got=P.curve(rows(c),c.grid,{flat:false,mu0:.4,priorSD:1.3});got.forEach((p,i)=>{near(p.mean,c.curve[i][0]);near(p.sd,c.curve[i][1]);});}});
