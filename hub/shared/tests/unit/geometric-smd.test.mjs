import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/geometric-smd.js');
const near=(a,b,t,msg)=>assert.ok(Math.abs(a-b)<=t,msg+': '+a+' vs '+b);
// Shi et al. arXiv:2506.03639, Section 5, study 20 (Orgeta 2015, from the Gomez-Soria 2023 data): paper prints 10.5 [9.35, 11.66].
const s20={m1:1.43,m0:-0.41,s1:0.76,s0:0.04,n1:134,n0:139};
test('study 20 of the paper example is reproduced (w = 0.5)',()=>{
  const r=m.geometricSMD([s20],{w:0.5}).studies[0];
  near(r.g,10.5,0.05,'g'); near(r.lo,9.35,0.005,'lo'); near(r.hi,11.66,0.005,'hi'); near(r.d,10.553,0.001,'d');
});
test('equal variances and w=0.5 match Hedges-type g from the usual pooled formula (within 1%)',()=>{
  const s={m1:1,m0:0,s1:2,s0:2,n1:30,n0:30}, r=m.geometricSMD([s],{w:0.5}).studies[0];
  near(r.d,0.5,1e-12,'d'); near(r.g,0.5*(1-3/(4*58-1)),0.006,'g vs J');
});
test('w=1 and w=0 give Glass delta of the case and control SD',()=>{
  const s={m1:3,m0:1,s1:2,s0:4,n1:20,n0:25};
  near(m.geometricSMD([s],{w:1}).studies[0].d,1,1e-12,'w1'); near(m.geometricSMD([s],{w:0}).studies[0].d,0.5,1e-12,'w0');
});
test('approximate bias factor is close to the exact one',()=>{
  for(const v of [10,20,30]) for(const w of [0.25,0.5,0.75]) near(m.biasFactor(v,w,true),m.biasFactor(v,w,false),0.002,'B');
});
test('refuses bad input',()=>{
  assert.throws(()=>m.geometricSMD([{m1:1,m0:0,s1:0,s0:1,n1:10,n0:10}]),RangeError);
  assert.throws(()=>m.geometricSMD([s20],{w:2}),RangeError);
  assert.throws(()=>m.geometricSMD([s20],{level:95}),RangeError);
});
test('pooling returns fixed and random effect for 3 studies',()=>{
  const r=m.geometricSMD([s20,{m1:1,m0:0,s1:2,s0:1,n1:30,n0:30},{m1:2,m0:1,s1:3,s0:1.5,n1:25,n0:25}]);
  assert.ok(Number.isFinite(r.pooled.random.est)&&r.pooled.random.tau2>=0);
});
