const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('configured correlation must not silently produce independent PSA',async()=>{
 const {PSAEngine}=harness();
 await assert.rejects(new PSAEngine({iterations:2,correlationMatrix:[[1]]}).run(project()),/Correlated sampling/);
});
