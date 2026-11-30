const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs'); const path=require('node:path'); const cp=require('node:child_process');
const {page}=require('./harness.cjs');
test('built-in example pooled values, FI/FQ, direction and every modification are unchanged for OR/RR/RD',()=>{
 const root=path.resolve(__dirname,'../..');
 const original=cp.execFileSync('git',['show','HEAD:fragility/index.html'],{cwd:root,encoding:'utf8'});
 const baseline=page(original), current=page();
 for(const measure of ['OR','RR','RD']) {
  baseline.el('measure').value=measure; baseline.ctx.run(); current.el('measure').value=measure; current.ctx.run();
  assert.equal(JSON.stringify(current.ctx.__almFragilityRState()),JSON.stringify(baseline.ctx.__almFragilityRState()));
  assert.equal(current.el('tbody').innerHTML,baseline.el('tbody').innerHTML);
  assert.equal(current.el('mods').innerHTML,baseline.el('mods').innerHTML);
 }
});
