const test=require('node:test');
const assert=require('node:assert/strict');
const BR=require('../../shared/benefit-risk-v1.js');
function input(){return {criteria:[{id:'x',type:'benefit',weight:1}],treatments:[{id:'A',perf:{x:{mean:0}}},{id:'B',perf:{x:{mean:1}}}],iterations:10,seed:1};}
test('direct API refuses malformed numeric cells, controls, maps and overflow',()=>{
 const cases=[
  x=>x.treatments[0].perf.x.mean=null, x=>x.treatments[0].perf.x.mean='0',
  x=>delete x.treatments[0].perf, x=>x.iterations=1.5, x=>x.iterations=0,
  x=>x.seed=-1, x=>x.criteria[0].weight=Infinity,
  x=>x.criteria.push({id:'y',type:'benefit',weight:1e308}),
  x=>{x.criteria[0].worst=-1e308;x.criteria[0].best=1e308;},
  x=>x.treatments[0].perf.x.se=-1, x=>x.treatments[0].perf.x.se=Infinity,
  x=>{x.treatments[0].perf.x.mean=1e308;x.treatments[0].perf.x.se=1e308;},
  x=>{x.criteria[0].weight=1e308;x.criteria.push({id:'y',type:'benefit',weight:1e308});x.treatments.forEach(t=>t.perf.y={mean:0});}
 ];
 for(const mutate of cases){const x=input();mutate(x);const r=BR.analyze(x);assert.equal(r.ok,false,mutate.toString());assert.equal(typeof r.error,'string');}
});
test('valid deterministic result and shared ties unchanged',()=>{
 const x=input();x.treatments[0].perf.x.mean=1;const r=BR.analyze(x);
 assert.equal(r.ok,true);assert.deepEqual(r.smaa.map(t=>t.pBest),[1,1]);assert.equal(r.evpi,0);
});
