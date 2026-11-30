const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('reject unsupported horizon/cycle domains rather than rounding or truncating',()=>{
 const {MarkovEngine}=harness(); const engine=new MarkovEngine({maxCycles:4});
 for(const settings of [{time_horizon:0},{cycle_length:0},{time_horizon:1.1},{time_horizon:5},{time_horizon:Infinity},{cycle_length:-1}])
   assert.throws(()=>engine.run(project(settings)),/whole positive cycles/);
 assert.equal(engine.run(project()).total_qalys,2);
});
