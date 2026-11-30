const test=require('node:test');
const assert=require('node:assert/strict');
const {serialize}=require('../export.js');
const BR=require('../../shared/benefit-risk-v1.js');
test('JSON roundtrip includes actual inputs and every result at full precision',()=>{
 const input={criteria:[{id:'x',type:'benefit',weight:1}],treatments:[{id:'A',perf:{x:{mean:0,se:0.1}}},{id:'B',perf:{x:{mean:1,se:0.2}}}],iterations:100,seed:4};
 const result=BR.analyze(input), exported=JSON.parse(serialize(input,result));
 assert.deepEqual(exported.input,input);assert.deepEqual(exported.result,result);
 assert.throws(()=>serialize(null,null),/successful analysis/);
});
