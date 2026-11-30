const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('PSA refuses nonfinite outcomes and repaired draws',async()=>{
 const {PSAEngine}=harness();
 for(const result of [{total_costs:NaN,total_qalys:1,warnings:[]},{total_costs:1,total_qalys:1,warnings:[{message:'repaired row alive'}]}]) {
  const e=new PSAEngine({iterations:2});e.markovEngine.run=()=>result;
  await assert.rejects(e.run(project()),/non-finite|input repair/);
 }
});
