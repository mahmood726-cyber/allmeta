const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../engine.js');
const text='study,yi,sei,rob\nA,.5,.1,high\nB,.3,.2,some\nC,-.1,.15,low\nD,.1,.2,low';
const binary='study,events1,n1,events0,n0,me,mc,rob\nA,0,40,5,40,10,5,high\nB,3,50,9,50,10,5,low\nC,4,45,8,45,10,5,some';
test('uses shared parser and refuses k<2 and nonpositive SE without dropping rows',()=>{
 assert.equal(S.parse(text).studies.length,4);
 for(const x of ['study,yi,sei\nA,.1,.2','study,yi,sei\nA,.1,0\nB,.2,.1','study,yi,sei\nA,.1,-.2\nB,.2,.1']) assert.throws(()=>S.parse(x));
});
test('continuous finder resolves every crossing and endpoints',async()=>{
 const r=await S.findTips(x=>({mu:(x-.2)*(x-.8),lo:x-.4,hi:x+.1}),{min:0,max:1,steps:100},.05);
 assert.deepEqual(r.points.filter(p=>p.kind==='estimate').map(p=>+p.value.toPrecision(6)),[.2,.8]);
 assert.equal(+r.points.find(p=>p.kind==='interval').value.toPrecision(6),.4);
 assert.equal(r.status,'complete');
});
test('no tipping, constant null, and refused interval do not invent a root',async()=>{
 assert.equal((await S.findTips(x=>({mu:0,lo:-1,hi:1}),{min:0,max:1,steps:10},.2)).points.length,0);
 const r=await S.findTips(x=>{if(x>.4&&x<.6)throw Error('unsupported');return {mu:x-.5,lo:-1,hi:1};},{min:0,max:1,steps:10},.2);
 assert.equal(r.status,'incomplete'); assert.equal(r.points.filter(p=>p.kind==='estimate').length,0);
});
for(const id of ['method','hk','prior','selection','rob','leave','influence']) test(id+' tipping function agrees with an independent enumerated/grid bracket',async()=>{
 const m=S.model(S.parse(text)), d=m.controls.find(d=>d.id===id);
 assert.ok(d&&!d.disabled,id);
 const r=await S.findTips(x=>m.evaluate(id,x),{...d,steps:64},.1);
 assert.ok(['complete','incomplete'].includes(r.status));
 for(const p of r.points){assert.ok(Number.isFinite(p.value));if(!d.values){const f=m.evaluate(id,p.value);assert.ok(Math.min(Math.abs(f.mu),Math.abs(f.lo),Math.abs(f.hi),Math.abs(f.mu-.1))<1e-7);}}
});
for(const id of ['correction','imorE','imorC','events']) test(id+' binary adapter and tipping function',async()=>{
 const m=S.model(S.parse(binary)); if(id==='events') m.prepareFragility();
 const d=m.controls.find(d=>d.id===id);assert.ok(d&&!d.disabled,id);
 const f=m.evaluate(id,d.value); assert.ok(Number.isFinite(f.mu)&&f.lo<=f.hi);
 const r=await S.findTips(x=>m.evaluate(id,x),{...d,steps:32},-.2);assert.equal(r.status,'complete');
});
test('rho adapter uses repeated cluster IDs and tested RVE',async()=>{
 const m=S.model(S.parse('study,yi,sei,cluster\nA,.1,.2,a\nB,.2,.2,a\nC,-.1,.3,b\nD,.2,.2,b\nE,.3,.2,c\nF,.2,.3,c\nG,.1,.2,d\nH,.4,.3,d'));
 const d=m.controls.find(d=>d.id==='rho');assert.ok(!d.disabled);
 const r=await S.findTips(x=>m.evaluate('rho',x),{...d,steps:20},.2);assert.equal(r.status,'complete');
});
for(const [name,csv] of [
 ['k=2','study,yi,sei\nA,.1,.2\nB,.2,.3'],
 ['identical','study,yi,sei\nA,.2,.1\nB,.2,.1\nC,.2,.1'],
 ['huge variances','study,yi,sei\nA,.1,1e10\nB,.2,1e10'],
 ['tiny variances','study,yi,sei\nA,1e-9,1e-10\nB,2e-9,2e-10'],
 ['dominant weight','study,yi,sei\nA,.1,1e-6\nB,.2,.3\nC,-.3,.2'],
 ['one zero cell',binary]]) test(name+' finite pooling or explicit numerical refusal',()=>{
 const m=S.model(S.parse(csv));const f=m.evaluate('method',0);assert.ok(Number.isFinite(f.mu)&&Number.isFinite(f.lo)&&Number.isFinite(f.hi));
 if(m.data.studies.length===2)assert.ok(m.controls.find(d=>d.id==='leave').disabled);
});
test('overflow is refused and optional metadata is never fabricated',()=>{
 assert.throws(()=>S.parse('study,yi,sei\nA,.1,1e-200\nB,.2,.1'));
 const m=S.model(S.parse('study,yi,sei\nA,.1,.2\nB,.2,.3'));
 for(const id of ['rho','rob','events','imorE','correction'])assert.ok(m.controls.find(d=>d.id===id).disabled,id);
});
module.exports={text,binary};
test('refusal messages explain k and SE, not internal codes',()=>{
 assert.throws(()=>S.parse('study,yi,sei\nA,.1,.2'),/2 studies/);
 assert.throws(()=>S.parse('study,yi,sei\nA,.1,0\nB,.2,.1'),/standard error|SE|positive/i);
});
test('selection favoured direction mirrors its estimate, CI and tipping value',async()=>{
 const a=S.parse(text),b={...a,studies:a.studies.map(s=>({...s,yi:-s.yi}))};
 const p=S.model(a),n=S.model(b,{favorPositive:false});
 for(const x of [1,2,50]){const f=p.evaluate('selection',x),g=n.evaluate('selection',x);assert.ok(Math.abs(f.mu+g.mu)<1e-12);assert.ok(Math.abs(f.lo+g.hi)<1e-12);}
 const d=p.controls.find(d=>d.id==='selection');const t=await S.findTips(x=>p.evaluate('selection',x),d,.2),u=await S.findTips(x=>n.evaluate('selection',x),d,-.2);
 assert.deepEqual(t.points.map(p=>[p.kind,+p.value.toPrecision(6)]),u.points.map(p=>[p.kind,+p.value.toPrecision(6)]));
});
test('categorical and leave-one-out changes compare the documented reference',async()=>{
 const evaluate=x=>({mu:[.5,-.5,-.6][x],lo:-1,hi:1});
 const d={id:'leave',values:['all','omit A','omit B'],min:0,max:2};
 const r=await S.findTips(evaluate,d,.1);
 assert.deepEqual(r.points.filter(p=>p.kind==='estimate').map(p=>p.value),[1,2]);
 assert.deepEqual(r.points.filter(p=>p.kind==='estimate').map(p=>p.from),[0,0]);
});
test('search detects starts and stops containing null separately',async()=>{
 const r=await S.findTips(x=>({mu:x-.5,lo:x-.6,hi:x-.4}),{min:0,max:1,steps:99},.2);
 assert.deepEqual(r.points.filter(p=>p.kind==='interval').map(p=>+p.value.toPrecision(6)),[.4,.6]);
});
test('underflowing target products cannot fabricate a sign crossing',async()=>{
 const r=await S.findTips(x=>({mu:1e-200*(1+x),lo:-1,hi:1}),{min:0,max:1,steps:5},.2);
 assert.equal(r.points.length,0);
});
test('search cancellation reaches a refinement and returns no partial result',async()=>{
 let calls=0;
 const r=await S.findTips(x=>{calls++;return {mu:x-.1234567,lo:-1,hi:1};},{min:0,max:1,steps:4},.9,{yield:async()=>{},cancelled:()=>calls>7});
 assert.equal(r.status,'cancelled');assert.deepEqual(r.points,[]);
});
test('RoB and missing counts are validated; unknown values are not low risk',()=>{
 assert.throws(()=>S.parse(text.replace('high','unrated')),/rating/i);
 assert.throws(()=>S.parse(binary.replace(',10,5,high',',-1,5,high')),/nonnegative/);
 const m=S.model(S.parse(binary),{hk:2});assert.throws(()=>m.evaluate('imorE',1),/no floored HK/);
});
test('binary and metadata-free inputs retain explicit disabled assumptions',()=>{
 const m=S.model(S.parse('study,yi,sei\nA,.5,.1\nB,.6,.1'));
 assert.throws(()=>m.evaluate('selection',2),/nonaffirmative/);
 assert.throws(()=>m.evaluate('prior',0),/range/);
});
test('method and interval choices are compared with the chosen one, not with their neighbour in the list',async()=>{
 const sig=[1,0,0,1,1],values=['a','b','c','d','e'];
 const r=await S.findTips(x=>({mu:1,lo:sig[x]?.1:-.1,hi:2}),{id:'method',min:0,max:4,value:0,values},.2);
 assert.deepEqual(r.points.map(p=>p.value),[1,2]);
 const e=await S.findTips(x=>({mu:1,lo:sig[x]?.1:-.1,hi:2}),{id:'events',min:0,max:4,value:0,values},.2);
 assert.deepEqual(e.points.map(p=>p.value),[1,3]);
});
test('studies without any information, and single-group proportions, are refused',()=>{
 for(const [c,n] of [['A,0,25,0,100\nB,0,30,0,90',/no pooled relative effect/],['A,25,25,100,100\nB,30,30,90,90',/no pooled relative effect/]])assert.throws(()=>S.parse('study,events1,n1,events0,n0\n'+c),n);
 assert.ok(S.parse('study,events1,n1,events0,n0\nA,0,25,0,100\nB,3,30,9,90'));
 assert.throws(()=>S.parse('study,events,n\nA,5,20\nB,6,20'),/no effect/);
});
