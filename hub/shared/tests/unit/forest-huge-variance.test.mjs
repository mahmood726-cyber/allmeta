import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), ref=require('./forest-huge-variance.json');
globalThis.AlmMaCore=require('../../../../shared/ma-core.js');
globalThis.AlmHetCI=require('../../../../shared/heterogeneity-ci.js');
const P=require('../../../../forest-plot/pooling-options.js');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a/b-1)<1e-6,`${a} != ${b}`);
for(const scale of [1,1e-150]) for(const method of ['DL','PM','REML']) test(`${method} Q-profile with scale ${scale}`,()=>{
 const rows=ref.input.y.map((est,i)=>({est:est*scale,se:ref.input.se[i]*scale}));
 const ci=globalThis.AlmHetCI.qProfileCI(rows);
 near(ci.tau2Lo,ref.tau2Lo*scale*scale); near(ci.tau2Hi,ref.tau2Hi*scale*scale);
 for(const ciMethod of ['classic','HK']) {
  const fit=P.analyze(rows,{method,ci:ciMethod,pi:'V'});
  near(fit.random.est,ref.mu*scale);near(fit.random.se,ref.se*scale);
  near(fit.het.tau2,ref.tau2*scale*scale);
  near(fit.het.tau2_lo,ref.tau2Lo*scale*scale);near(fit.het.tau2_hi,ref.tau2Hi*scale*scale);
 }
});
