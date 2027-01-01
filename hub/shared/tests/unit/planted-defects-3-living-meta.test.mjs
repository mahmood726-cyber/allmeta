import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPage} from './helpers/page-vm.mjs';
const L=loadPage('living-meta/living-meta-complete.html',{
  shared:['shared/ma-core.js','shared/upper-tail.js']
}).ctx.LMA;

test('PD3 living-meta: two-study PI uses t_(k-1), and a single study has no PI', () => {
  // Identical artificial effects imply tau^2=0 and SE=sqrt(0.09/2).
  // t_1 is Cauchy, so its 97.5% quantile is cot(pi*0.025), independently of ma-core.
  const half=Math.sqrt(0.09/2)/Math.tan(Math.PI*0.025);
  for(const method of ['DL','REML']) {
    const r=L.metaAnalysis([0.4,0.4],[0.09,0.09],{method});
    assert.equal(r.k,2);assert.equal(r.pi_df,1);
    assert.ok(Math.abs(r.pi_lower-(0.4-half))<1e-6);
    assert.ok(Math.abs(r.pi_upper-(0.4+half))<1e-6);
    const one=L.metaAnalysis([0.4],[0.09],{method});
    assert.equal(one.pi_lower,null);assert.equal(one.pi_upper,null);assert.equal(one.pi_df,null);
  }
});
