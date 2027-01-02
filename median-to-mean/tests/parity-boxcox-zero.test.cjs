"use strict";
// A minimum (or Q1) of 0 is ordinary data: length of stay, counts, pain scores. R's optimize() replaces the
// undefined criterion at lambda <= 0 by the largest double, so it stays in lambda > 0.
// References: estmeansd 1.0.1, R 4.6.0, bc.mean.sd(..., avoid.mc = TRUE) -> est.mean, est.sd, shape.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const api=require('../parity-b1.js').create(page().ctx);
const cases=[
 [{'min.val':0,'q1.val':4,'med.val':6,'q3.val':11,'max.val':40,n:50},8.61901215,7.95883946,0.310882],
 [{'min.val':0,'med.val':5,'max.val':30,n:50},6.71750518,6.04658963,0.386858],
 [{'min.val':0,'q1.val':0,'med.val':2,'q3.val':5,'max.val':14,n:20},2.11285450,2.11584391,0.399162],
 [{'q1.val':0,'med.val':1,'q3.val':3,n:50},1.15140077,0.87602993,0.630936],
 [{'min.val':0,'q1.val':2,'med.val':5,'q3.val':9,'max.val':30,n:200},6.19943087,5.24399437,0.393643],
];
for(const [input,mean,sd,shape] of cases) test('Box-Cox with a zero quantile: '+JSON.stringify(input),()=>{
 const r=api.boxCox(input);
 for(const [key,want] of [['est.mean',mean],['est.sd',sd],['shape',shape]])
  assert.ok(Math.abs(r[key]-want)<=1e-4*want,`${key}: ${r[key]} vs R ${want}`);
});
// estmeansd stops with an error when the median is 0 too; the page must not invent an estimate.
for(const input of [{'min.val':0,'med.val':0,'max.val':5,n:20},{'q1.val':0,'med.val':0,'q3.val':5,n:20}])
 test('Box-Cox refuses a zero median, as R does: '+JSON.stringify(input),()=>assert.throws(()=>api.boxCox(input),/row 1/));
// The median on top of a neighbouring quantile leaves the symmetry criterion flat (upper side: R's optimize() ends at
// lambda ~ -2 or 3, e.g. mean 5.489, SD 26.79 for 0/1/1, n 20) or infinite (lower side; R then reports the end of its search
// interval, reproduced here with a warning) at every lambda.
const unidentified=[
 {'min.val':0,'med.val':1,'max.val':1,n:20},
 {'min.val':2,'med.val':5,'max.val':5,n:50},
 {'min.val':3,'med.val':3,'max.val':9,n:50},
 {'q1.val':2,'med.val':4,'q3.val':4,n:50},
 {'q1.val':4,'med.val':4,'q3.val':9,n:50},
 {'min.val':1,'q1.val':4,'med.val':4,'q3.val':4,'max.val':9,n:50},
 {'min.val':1,'q1.val':2,'med.val':4,'q3.val':4,'max.val':4,n:50},
];
for(const input of unidentified){
 const lower=input['min.val']===input['med.val']||input['q1.val']===input['med.val']&&input['q3.val']!==input['med.val'];
 test(`Box-Cox ${lower?'warns about':'refuses'} quantiles that cannot identify the power: `+JSON.stringify(input),()=>{
  if(lower)assert.match(api.boxCox(input).warning,/cannot be identified/);
  else assert.throws(()=>api.boxCox(input),/row 1.*cannot be identified/);
 });
}
test('the Box-Cox panel shows the warning next to the numbers',()=>{
 const p=page(),m=require('../parity-b1.js');m.wire(p.document,m.create(p.ctx));
 const set=(id,v)=>{p.document.getElementById(id).value=v;};
 set('scenario','C3');set('q1','4');set('m','4');set('q3','9');set('n','50');
 p.document.getElementById('bc-run').listeners.click();
 assert.match(p.document.getElementById('bc-output').textContent,/Estimated mean[\s\S]*Warning: .*cannot be identified/);
});
// One tied upper quantile still leaves the range to identify the power.
test('Box-Cox still fits when only Q3 equals the median',()=>{
 const r=api.boxCox({'min.val':1,'q1.val':2,'med.val':4,'q3.val':4,'max.val':9,n:50});
 assert.equal(r.warning,undefined);assert.ok(r['est.mean']>1&&r['est.mean']<9&&r['est.sd']>0);
});
// The five-number tool's BC method reproduces estmeansd even here (R's answer, R's warning), so it must say the answer is not usable.
const estmeansd=require('../fivenum-estmeansd.js');
const short=i=>({min:i['min.val'],q1:i['q1.val'],median:i['med.val'],q3:i['q3.val'],max:i['max.val'],n:i.n});
for(const input of unidentified) test('BC in the five-number tool flags an unidentified power: '+JSON.stringify(input),()=>{
 const r=estmeansd.estimate('bc',short(input));
 if(!r.failed)assert.ok(r.warnings.some(w=>/cannot be identified/.test(w)),JSON.stringify(r));
});
test('Q1 = median = Q3: estmeansd 1.0.1 stops with an error, so neither tool prints a number',()=>{
 const input={'min.val':0,'q1.val':1,'med.val':1,'q3.val':1,'max.val':10,n:20};
 assert.throws(()=>api.boxCox(input),/row 1.*cannot be identified/);
 assert.ok(estmeansd.estimate('bc',short(input)).failed);
});
test('BC in the five-number tool does not flag an identified power',()=>{
 const r=estmeansd.estimate('bc',{min:1,q1:2,median:4,q3:4,max:9,n:50});
 assert.ok(!r.failed&&!r.warnings.some(w=>/cannot be identified/.test(w)));
});
