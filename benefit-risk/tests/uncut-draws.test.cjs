const test=require('node:test'),assert=require('node:assert/strict');
const BR=require('../../shared/benefit-risk-v1.js');
const {buildScript}=require('../r-verify.js');
const one=(type,a,b,extra)=>({criteria:[Object.assign({id:'x',name:'X',type,weight:1},extra)],
 treatments:[{id:'A',name:'A',perf:{x:{mean:a,se:5}}},{id:'B',name:'B',perf:{x:{mean:b,se:5}}}],iterations:200000,seed:7});
const pOf=(r,id)=>r.smaa.find(x=>x.id===id).pBest;
const Phi=0.55623145800914;   // pnorm(1/sqrt(50)) in R
test('one criterion: P(best) is the normal probability that the draw is better, with no shared firsts',()=>{
 for(const [type,a,b] of [['benefit',10,9],['harm',9,10]]){
  const r=BR.analyze(one(type,a,b));
  assert.ok(Math.abs(pOf(r,'A')-Phi)<0.005,type+' A '+pOf(r,'A'));
  assert.ok(Math.abs(pOf(r,'A')+pOf(r,'B')-1)<1e-12);
 }
});
test('one criterion: simulated mean value equals the score at the entered mean',()=>{
 const r=BR.analyze(one('benefit',10,9));
 for(const id of ['A','B'])assert.ok(Math.abs(r.smaa.find(x=>x.id===id).meanValue-r.deterministic.find(x=>x.id===id).value)<0.003);
});
test('equal entered means: simulated draws are not cut at the ends of the scale',()=>{
 const r=BR.analyze(one('benefit',10,10));
 assert.ok(Math.abs(pOf(r,'A')-0.5)<0.005);
 assert.ok(Math.abs(pOf(r,'A')+pOf(r,'B')-1)<1e-12);
});
test('the score at the entered means is unchanged when no SE is entered',()=>{
 const i=one('benefit',10,9);i.treatments.forEach(t=>delete t.perf.x.se);
 assert.deepEqual(BR.analyze(i).deterministic.map(x=>[x.id,x.value]),[['A',1],['B',0]]);
});
test('endpoints the user enters still bound the simulated values',()=>{
 const r=BR.analyze(one('benefit',10,9,{worst:0,best:5}));
 const s=r.smaa.find(x=>x.id==='A');
 assert.ok(s.meanValue<=1&&s.pBest+pOf(r,'B')>1.2);   // both usually past `best`, so both tie at 1
});
test('the R script cuts draws only for endpoints the user entered',()=>{
 const input=one('benefit',10,9);input.iterations=10;
 const s=buildScript({input,result:BR.analyze(input)});
 assert.match(s,/pvv\(x, worst\[j\], best\[j\], entered\[j\]\)/);
});
