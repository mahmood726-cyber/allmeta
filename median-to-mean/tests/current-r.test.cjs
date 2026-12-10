const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const run=require('./r-run.cjs');
for(const scenario of ['C1','C2','C3']) test(scenario+' stored estimates agree with base R closed forms',()=>{
 const p=page();p.set({scenario});
 const out=run(p.ctx.__almM2MRScript(),'current-'+scenario);
 assert.match(out,/^(?:PARTIAL MATCH|MATCH) (\d+)\/\1/m);
});
test('planted numerical error fails the R comparison',()=>{
 const p=page();p.ctx.__almLastM2M().estimates[0].mean+=0.01;
 assert.match(run(p.ctx.__almM2MRScript(),'current-planted'),/^MISMATCH/m);
});
test('refused sample size is not numerical agreement',()=>{
 const p=page();p.set({n:1});
 assert.match(run(p.ctx.__almM2MRScript(),'current-refused'),/^NOT CHECKED/m);
});
