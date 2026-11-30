const {test}=require('node:test');const assert=require('node:assert/strict');
const P=require('../parity-b2.js'),F=require('./fixtures/parity-b2-oracle.json');
const rows=c=>c.y.map((est,i)=>({est,se:c.se[i]}));
// Metric: |app - R| / max(1, |R|); closed form 1e-6, iterative EB 1e-4.
function near(a,b,tol=1e-6){assert.ok(Number.isFinite(a)&&Math.abs(a-b)/Math.max(1,Math.abs(b))<=tol,`${a} versus ${b}`);}
test('hsk agrees with pinned R oracle',()=>{assert.equal(F.versions.bayesmeta,'3.5');assert.equal(F.versions.metafor,'5.2.1');for(const c of F.cases)near(P.HSk(rows(c)),c.fits.HSk.tau2,1e-6);
 for(const [key,v] of Object.entries(F.validation))if(key.startsWith('HSk:')){const r=[.2,-.3,.7].map((est,i)=>({est,se:Number(key.split(':')[1].split(',')[i])}));if(v.accepted)near(P.HSk(r),v.tau2,1e-6);else assert.throws(()=>P.HSk(r),/Row 2.*SE = 0/);}});
