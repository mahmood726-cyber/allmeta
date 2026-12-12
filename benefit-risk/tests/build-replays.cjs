const fs=require('node:fs'),path=require('node:path');
const {page}=require('./page-harness.cjs');
const BR=require('../../shared/benefit-risk-v1.js');
const {buildScript}=require('../r-verify.js');
const example=page().example();
fs.writeFileSync(path.join(__dirname,'example-replay.R'),buildScript(example));
const input={criteria:[{id:'benefit',type:'benefit',weight:0.6,worst:0,best:10},{id:'harm',type:'harm',weight:0.4,worst:20,best:0}],treatments:[{id:'A',perf:{benefit:{mean:2,se:0.1},harm:{mean:5,se:0.2}}},{id:'B',perf:{benefit:{mean:8,se:0.3},harm:{mean:10,se:0.1}}}],iterations:1000,seed:0};
fs.writeFileSync(path.join(__dirname,'endpoints-replay.R'),buildScript({input,result:BR.analyze(input)}));
console.log('Wrote example-replay.R and endpoints-replay.R from actual engine outputs.');
