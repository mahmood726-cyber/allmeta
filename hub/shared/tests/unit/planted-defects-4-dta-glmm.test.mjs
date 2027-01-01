import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const C=createRequire(import.meta.url)('../../../../dta-glmm/copas-t.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} versus ${b}`);
const rows=Array.from({length:5},(_,i)=>({tp:10+i,fn:3+i%2,fp:2+i%3,tn:20+i}));
test('PD4 DTA: five valid studies are accepted, and no-selection output counts studies without inventing missing ones',()=>{
  assert.equal(C.check(rows),rows);assert.throws(()=>C.check(rows.slice(1)),/At least 5/);
  // The page may supply its existing fit through opts.base; this is a contract fixture, not a fitted-data claim.
  const base={par:{muA:1,muB:2,l11:0.5,l21:0.1,l22:0.6},logLik:-30,converged:true,between:{onBoundary:false},covarianceUsable:false};
  const f=C.fit(rows,{c0:1,c1:1,ps:[1],base});assert.equal(f.k,5);assert.equal(f.rows.length,1);assert.equal(f.rows[0].unpublished,0);
});
test('PD4 DTA: HSROC alpha, beta and theta invert to the original sensitivity and specificity logits',()=>{
  const th=[1.2,2.4,0.6,-0.2,0.9],s=C.summary(th),r=Math.exp(-s.beta);
  near((s.alpha/2+s.theta)*Math.sqrt(r),th[0]);near((s.alpha/2-s.theta)/Math.sqrt(r),th[1]);
});
test('PD4 DTA: plotted SROC is increasing and joins the two probability boundaries',()=>{
  const points=C.srocPoints(1.7,0.8);
  assert.deepEqual(points[0],{fpr:0,sens:0});assert.deepEqual(points.at(-1),{fpr:1,sens:1});
  for(let i=1;i<points.length;i++){assert.ok(points[i].fpr>points[i-1].fpr);assert.ok(points[i].sens>points[i-1].sens);}
  const middle=points.find(p=>p.fpr===0.5);near(middle.sens,1/(1+Math.exp(-1.7)));
});
test('PD4 DTA: minimum publication probability is accepted before obtaining the base fit',()=>{
  const reached=new Error('base requested'),opts={c0:1,c1:1,ps:[0.05],get base(){throw reached;}};
  // Isolate input acceptance from an expensive optimiser; below-minimum values must fail first.
  assert.throws(()=>C.fit(rows,opts),e=>e===reached);
  assert.throws(()=>C.fit(rows,{c0:1,c1:1,ps:[0.049],get base(){throw reached;}}),/between 0.05 and 1/);
});
test('PD4 DTA: SAUC is withheld when either random-effect marginal SD degenerates',()=>{
  for(const th of [[1,2,0,0.2,0.5],[1,2,0.5,0,0]])assert.equal(C.summary(th).sauc,null);
});
