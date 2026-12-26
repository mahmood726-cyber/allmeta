"use strict";
// Requirement: for summaries taken from irregular (seeded-sample) data, the opt-in Box-Cox
// panel engine reproduces estmeansd 1.0.1 bc.mean.sd(avoid.mc=TRUE, preserve.tail=FALSE)
// for est.mean, est.sd, location, scale and lambda (shape) within 1e-4 relative error
// (iterative fit + numerical integration). Oracle: fixtures/boxcox-sampled-oracle.json,
// produced by parity-boxcox-sampled-oracle.R running the real package.
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {page}=require('./page-harness.cjs');
const oracle=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/boxcox-sampled-oracle.json'),'utf8'));
const KEYS=['est.mean','est.sd','location','scale','shape'];
test('oracle provenance: real estmeansd 1.0.1, deterministic (no Monte Carlo), non-trivial corpus',()=>{
 assert.equal(oracle.meta.estmeansd,'1.0.1');
 assert.match(oracle.meta.options,/avoid\.mc=TRUE/);
 assert.ok(oracle.cases.length>=70,'corpus size '+oracle.cases.length);
 for(const c of oracle.cases){assert.ok(!c.result.error,c.id);assert.equal(c.result['used.mc'],false,c.id);}
 for(const s of ['S1','S2','S3'])assert.ok(oracle.cases.some(c=>c.id.endsWith('-'+s)),s);
});
for(const c of oracle.cases) test('Box-Cox sampled-quantile parity: '+c.id,()=>{
 const api=require('../parity-b1.js').create(page().ctx),actual=api.boxCox(c.input);
 for(const key of KEYS){
  const want=c.result[key],got=actual[key],rel=Math.abs(got-want)/Math.max(1,Math.abs(want));
  assert.ok(Number.isFinite(got)&&rel<=1e-4,`${c.id} ${key}: app ${got} vs R ${want}; rel ${rel}`);
 }
});
