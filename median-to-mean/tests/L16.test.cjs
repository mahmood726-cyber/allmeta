const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const run=require('./r-run.cjs');
test('missing estimate pairs are NOT CHECKED, never successful comparisons',()=>{
 const p=page();p.set({m:''});
 const out=run(p.ctx.__almM2MRScript(),'L16-missing');
 assert.doesNotMatch(out,/mean\s+R NA\s+page NA\s+\|diff\| -\s+ok/);
 assert.match(out,/mean\s+NOT CHECKED/);
});
test('scope explicitly distinguishes stored values from display and accuracy checks',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 assert.match(html,/stored full-precision estimates/);
 assert.match(html,/NOT CHECKED/);
 assert.match(html,/not.*estimator accuracy/);
});

test('a missing page value against a finite R value is a mismatch',()=>{
 const p=page();p.ctx.__almLastM2M().estimates[0].mean=NaN;
 assert.match(run(p.ctx.__almM2MRScript(),'L16-one-missing'),/^MISMATCH/m);
});
