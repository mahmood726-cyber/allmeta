const test=require('node:test');
const assert=require('node:assert/strict');
const {controls}=require('../input.js');
const {buildScript}=require('../r-verify.js');
const BR=require('../../shared/benefit-risk-v1.js');
test('iteration and seed controls refuse coercion and enforce documented integer bounds',()=>{
 for(const v of ['', '0', '-1', '1.5', '2junk', 'Infinity', '999', '1500']) assert.ok(controls(v,'1').issues.length,v);
 for(const v of ['', '-1', '1.5', '4294967296','NaN']) assert.ok(controls('1000',v).issues.length,v);
 assert.deepEqual(controls('10000','0'),{iterations:10000,seed:0,issues:[]});
});
test('R receives effective engine settings',()=>{
 const input={criteria:[{id:'x',type:'benefit',weight:1}],treatments:[{id:'A',perf:{x:{mean:0}}},{id:'B',perf:{x:{mean:1}}}]};
 const result=BR.analyze(input); assert.match(buildScript({input,result}),/iters <- 10000; seed <- 12345/);
});
