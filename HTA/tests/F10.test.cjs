const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness}=require('./lane-harness.cjs');
test('reject invalid sampler domains and unknown families',()=>{
 const {PSAEngine}=harness(); const e=new PSAEngine();
 for(const dist of [{type:'typo'},{type:'beta',mean:.5,se:1},{type:'normal',sd:-1},
   {type:'gamma',shape:0,scale:1},{type:'uniform',min:2,max:1},{type:'triangular',min:0,mode:2,max:1},
   {type:'lognormal',meanlog:0,sdlog:-1}]) assert.throws(()=>e.sampleDistribution(dist,.5),/Invalid|Unsupported/);
 assert.equal(e.sampleDistribution({type:'fixed'},.5),.5);
});
