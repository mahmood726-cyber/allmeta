import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const M=require('../../../../shared/rare-events-glmm.js');
const close=(a,b,label)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b)),`${label}: ${a} != ${b}`);
const rows=[[2,120,4,120],[3,150,6,150],[1,80,2,80],[4,200,8,200],[2,160,4,160],[3,180,6,180]].map(([events_T,n_T,events_C,n_C])=>({events_T,n_T,events_C,n_C}));
const swap=r=>r.map(s=>({events_T:s.events_C,n_T:s.n_C,events_C:s.events_T,n_C:s.n_T}));
test('rare-events engine is the page script target',()=>{
  assert.ok(readFileSync(new URL('../../../../rare-events-glmm/index.html',import.meta.url),'utf8').includes('src="../shared/rare-events-glmm.js"'));
});
for(const model of ['UM.FS','UM.RS','CM.AL','CM.EL']) {
  test(`rare-events ${model}: study permutation`,()=>{
    const a=M.fitModel(model,rows),b=M.fitModel(model,[...rows].reverse());
    assert.equal(a.ok,true,JSON.stringify(a));assert.equal(b.ok,true,JSON.stringify(b));
    for(const key of ['theta','se_theta','tau2'])close(a[key],b[key],key);
  });
  test(`rare-events ${model}: arm reversal at zero heterogeneity`,()=>{
    const a=M.fitModel(model,rows),b=M.fitModel(model,swap(rows));
    assert.equal(a.ok,true);assert.equal(b.ok,true);
    // Nonzero random-slope variance changes unconditional model semantics under arm reversal.
    // This synthetic dataset deliberately exercises their common-effect boundary instead.
    close(a.tau2,0,'original tau2 boundary');close(b.tau2,0,'reversed tau2 boundary');
    close(a.theta,-b.theta,'log OR reversal');close(a.se_theta,b.se_theta,'SE');
  });
}
for(const model of ['CM.AL','CM.EL']) {
  test(`rare-events ${model}: zero cells and heterogeneous arm reversal`,()=>{
    const r=[[0,100,5,130],[6,140,1,100],[1,80,8,120],[10,150,2,130],[2,90,4,100]].map(([events_T,n_T,events_C,n_C])=>({events_T,n_T,events_C,n_C}));
    const a=M.fitModel(model,r),b=M.fitModel(model,swap(r));
    assert.equal(a.ok,true);assert.equal(b.ok,true);
    close(a.theta,-b.theta,'log OR reversal');close(a.se_theta,b.se_theta,'SE');close(a.tau2,b.tau2,'tau2');
  });
}
