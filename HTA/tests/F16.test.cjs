const {test}=require('node:test');const assert=require('node:assert/strict');const {harness}=require('./lane-harness.cjs');
test('named compatibility probabilities use their named thresholds',()=>{
 const {PSAEngine}=harness();const e=new PSAEngine();const r=e.computeSummary([25000],[1],[25000],{wtp_thresholds:[7800]});
 assert.equal(r.prob_ce_30k,1);
});
