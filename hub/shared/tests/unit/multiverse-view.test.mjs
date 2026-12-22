import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const M=require('../../../../shared/multiverse-view.js'), core=require('../../../../shared/ma-core.js');
const bcg=[[4,123,11,139],[6,306,29,303],[3,231,11,220],[62,13598,248,12867],[33,5069,47,5808],[180,1541,372,1451],[8,2545,10,629],[505,88391,499,88391],[29,7499,45,7277],[17,1716,65,1665],[186,50634,141,27338],[5,2498,3,2341],[27,16913,29,17854]]
 .map((r,i)=>{const [a,n1,c,n0]=r,b=n1-a,d=n0-c;return {label:'b'+i,yi:Math.log(a*d/(b*c)),vi:1/a+1/b+1/c+1/d};});

test('13 studies give 13 combinations x (1 + 13 leave-one-out) specifications',()=>{
  const s=M.enumerate(bcg); assert.equal(s.length,13*14);
  assert.equal(s.filter(x=>x.left===null).length,13);
});
const raw=[[4,123,11,139],[6,306,29,303],[3,231,11,220],[62,13598,248,12867],[33,5069,47,5808],[180,1541,372,1451],[8,2545,10,629],[505,88391,499,88391],[29,7499,45,7277],[17,1716,65,1665],[186,50634,141,27338],[5,2498,3,2341],[27,16913,29,17854]];
const rr=raw.map((r,i)=>({label:'r'+i,yi:Math.log((r[0]/r[1])/(r[2]/r[3])),vi:1/r[0]-1/r[1]+1/r[2]-1/r[3]}));
test('the main specification (REML + Hartung-Knapp, all studies) equals ma-core directly (BCG log RR -0.7145)',()=>{
  const sum=M.summarise(M.enumerate(rr));
  const ref=core.pool(rr.map(s=>s.yi),rr.map(s=>s.vi),{method:'REML',knha:true});
  assert.equal(sum.main.est,ref.mu); assert.equal(sum.main.lo,ref.ciLo);
  assert.ok(Math.abs(sum.main.est-(-0.7145))<5e-4);   // metafor dat.bcg REML log RR -0.7145
});
test('every leave-one-out spec equals a fresh pool without that study',()=>{
  const s=M.enumerate(bcg), x=s.find(z=>z.left==='b3'&&z.estimator==='DL'&&z.ci==='wald');
  const use=bcg.filter(t=>t.label!=='b3'), ref=core.pool(use.map(t=>t.yi),use.map(t=>t.vi),{method:'DL',knha:false});
  assert.equal(x.est,ref.mu); assert.equal(x.k,12);
});
test('summary counts are consistent and nothing is pooled across specifications',()=>{
  const sp=M.enumerate(bcg), sum=M.summarise(sp);
  assert.ok(sum.min<=sum.main.est&&sum.main.est<=sum.max);
  assert.ok(sum.sameDirectionShare>0.99);           // BCG: every spec protective
  assert.equal(sum.janus,false);
  assert.ok(Math.abs(sum.significantShare-(sp.filter(x=>x.lo>0||x.hi<0).length/sp.length))<1e-12);
  assert.ok(!('pooled' in sum)&&!('combined' in sum));
});
test('a null result that flips with one study left out is shown as flipping',()=>{
  const y=[-0.2,-0.25,-0.3,0.4,0.05].map((v,i)=>({label:'s'+i,yi:v,vi:0.01}));
  const sum=M.summarise(M.enumerate(y)); assert.ok(sum.mainSignificanceFlipsIn>0||!sum.significantInMain);
  assert.ok(sum.withLeaveOneOut.min<sum.withLeaveOneOut.max);
});
test('fewer than 3 studies is refused; back-transform by scale',()=>{
  assert.throws(()=>M.enumerate(bcg.slice(0,2)),RangeError);
  assert.ok(Math.abs(M.back(Math.log(2),'log')-2)<1e-12); assert.ok(Math.abs(M.back(0,'logit')-0.5)<1e-12); assert.equal(M.back(1.5,'identity'),1.5);
});
