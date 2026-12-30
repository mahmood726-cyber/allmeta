import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),C=require('../../../../rare-events-glmm/copas-heckman.js'),P=require('../../../../rare-events-glmm/profile-bartlett.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-6,`${a} versus ${b}`);
test('PD4 rare events: publication share is observed divided by observed plus expected missing studies',()=>{
  const n=[20,35,60,100],r=C.alphas(n,0.6,0.9);
  const missing=r.a.reduce((s,a)=>s+1/Math.exp(C.logPhi(a))-1,0);
  near(r.M,missing);near(r.share,n.length/(n.length+missing));assert.ok(r.share>0.6 && r.share<0.9);
});
test('PD4 rare events: interval contact with zero includes the null on both sides',()=>{
  for(const ci of [{lo:0,hi:1},{lo:-1,hi:0},{lo:0,hi:0}])assert.equal(C.verdict(ci),'includes');
  assert.equal(C.verdict({lo:0.01,hi:1}),'above');assert.equal(C.verdict({lo:-1,hi:-0.01}),'below');
  assert.equal(C.verdict({lo:NaN,hi:1}),'none');
});
test('PD4 rare events: an asymmetric high-event table retains the full treatment-count support',()=>{
  // Conditional counts 3,4,5 have combinatorial weights 10,10,1 at OR=1.
  const T=P.table({a:4,c:1,n1:5,n2:2}),r=P.exact(T,0);
  assert.equal(T.lo,3);assert.equal(T.hi,5);
  near(r.l,Math.log(10/21));near(r.d,4-75/21);near(r.v,275/21-(75/21)**2);
});
const pair=[{label:'A',events_T:2,n_T:20,events_C:3,n_C:25},{label:'B',events_T:4,n_T:30,events_C:2,n_C:28}];
test('PD4 rare events: two informative studies and 50 percent confidence are supported boundaries',()=>{
  assert.equal(P.setup(pair).k,2);
  const r=P.analyse(pair,50);assert.equal(r.k,2);assert.equal(r.level,50);
  for(const ci of Object.values(r.intervals))assert.ok(ci.lo<r.theta && r.theta<ci.hi);
  assert.throws(()=>P.setup(pair.slice(0,1)),/at least 2/);
  assert.throws(()=>P.analyse(pair,49.9),/Confidence level/);
});
test('PD4 rare events: reported tau squared reconstructs the maximized heterogeneous likelihood',()=>{
  const rows=[[12,100,5,100],[3,80,14,85],[20,120,9,118],[2,60,3,62]].map(([events_T,n_T,events_C,n_C],i)=>({label:`S${i}`,events_T,n_T,events_C,n_C}));
  // Same local artificial count fixture as the existing heterogeneity check; no external study identity.
  const S=P.setup(rows),best=P.maximum(S),r=P.analyse(rows,95);
  assert.ok(best.tau>0 && Math.abs(best.tau-1)>0.01);
  near(P.nll(S.Ts,r.theta,Math.sqrt(r.tau2)),best.nll);
});
