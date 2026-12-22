// Default scale when worst and best are not entered: it must cover the 95% intervals of the entered
// values (as JSMAA/ADDIS do), so a low-weight criterion with nearly equal means cannot decide P(best).
// Reference numbers: an independent R 4.6.0 simulation (rnorm, 400,000 draws, set.seed(20261212)).
const test=require('node:test'),assert=require('node:assert/strict');
const BR=require('../../shared/benefit-risk-v1.js');
const {buildScript}=require('../r-verify.js');
const {page}=require('./page-harness.cjs');
const Z=1.959963984540054;   // qnorm(0.975)
const dom=()=>({criteria:[{id:'eff',name:'Efficacy',type:'benefit',weight:0.9},{id:'ae',name:'AE %',type:'harm',weight:0.1}],
 treatments:[{id:'A',name:'A',perf:{eff:{mean:10,se:1},ae:{mean:5,se:2}}},{id:'B',name:'B',perf:{eff:{mean:0,se:1},ae:{mean:4.9,se:2}}}],iterations:20000,seed:12345});
const by=(list,id)=>list.find(x=>x.id===id);
const close=(a,b,tol,msg)=>assert.ok(Math.abs(a-b)<=tol,(msg||'')+' got '+a+' want '+b);
test('a low-weight criterion with nearly equal means does not decide P(best) or inflate EVPI',()=>{
 const r=BR.analyze(dom());
 assert.equal(by(r.smaa,'A').pBest,1);            // R: 1.0000
 assert.equal(by(r.smaa,'B').pBest,0);            // R: 0.0000
 assert.ok(r.evpi<1e-6,'EVPI '+r.evpi);           // R: 0.0000
 close(by(r.deterministic,'A').value,0.8226,5e-5,'score A');   // R: 0.8226
 close(by(r.deterministic,'B').value,0.1774,5e-5,'score B');   // R: 0.1774
});
test('the default scale runs from the lowest lower 95% limit to the highest upper 95% limit',()=>{
 const r=BR.analyze(dom());
 close(by(r.ranges,'eff').worst,0-Z*1,1e-12);close(by(r.ranges,'eff').best,10+Z*1,1e-12);
 close(by(r.ranges,'ae').worst,5+Z*2,1e-12);close(by(r.ranges,'ae').best,4.9-Z*2,1e-12);   // harm: worst is the high end
});
test('one criterion: P(best) stays the normal probability and EVPI stays on the value scale',()=>{
 const r=BR.analyze({criteria:[{id:'x',name:'X',type:'benefit',weight:1}],
  treatments:[{id:'A',name:'A',perf:{x:{mean:10,se:5}}},{id:'B',name:'B',perf:{x:{mean:9,se:5}}}],iterations:200000,seed:7});
 close(by(r.smaa,'A').pBest,0.55623145800914,0.005,'P(A best)');   // pnorm(1/sqrt(50))
 close(by(r.smaa,'A').pBest+by(r.smaa,'B').pBest,1,1e-12);
 close(by(r.deterministic,'A').value,0.5243,5e-5);                 // R: 0.5243
 close(by(r.deterministic,'B').value,0.4757,5e-5);                 // R: 0.4757
 close(r.evpi,0.1139,0.003,'EVPI');                                // R: 0.1139 (was 2.35 with the scale from the means)
 close(by(r.smaa,'A').meanValue,by(r.deterministic,'A').value,0.003,'simulated mean = score');
});
test('with no SE the scale still comes from the entered means',()=>{
 const r=BR.analyze({criteria:[{id:'x',type:'benefit',weight:1}],treatments:[{id:'A',perf:{x:{mean:10}}},{id:'B',perf:{x:{mean:9}}}],iterations:10,seed:1});
 assert.deepEqual(r.ranges,[{id:'x',worst:9,best:10}]);
 assert.deepEqual(r.deterministic.map(x=>[x.id,x.value]),[['A',1],['B',0]]);
});
test('entered endpoints are used as typed',()=>{
 const i=dom();i.criteria[1].worst=10;i.criteria[1].best=0;
 const r=BR.analyze(i);
 assert.deepEqual(by(r.ranges,'ae'),{id:'ae',worst:10,best:0});
});
test('built-in example on the default scale',()=>{
 const r=page().example().result;
 const d=id=>by(r.deterministic,id).value,p=id=>by(r.smaa,id).pBest;
 close(d('Tirzepatide'),0.6575,5e-5);close(d('Semaglutide'),0.5535,5e-5);close(d('Liraglutide'),0.3266,5e-5);   // R
 close(p('Tirzepatide'),0.8768,0.01);close(p('Semaglutide'),0.1232,0.01);close(p('Liraglutide'),0,0.001);        // R
 close(r.evpi,0.0055,0.001);                                                                                     // R
});
test('the R script builds the same default scale',()=>{
 const input=dom();input.iterations=10;
 const s=buildScript({input,result:BR.analyze(input)});
 assert.match(s,/Z95 <- 1\.959963984540054/);
 assert.match(s,/min\(perf_mean\[, j\] - Z95 \* se0\[, j\]\)/);
});
