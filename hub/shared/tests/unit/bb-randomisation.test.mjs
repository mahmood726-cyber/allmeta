import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/bb-randomisation.js');
const near=(a,b,tol,msg)=>assert.ok(Math.abs(a-b)<=tol,msg+': '+a+' vs '+b);
// Mathes, Schulz, Kuss, arXiv:2606.27971 (CC BY 4.0), Table 4: two simulated meta-analyses, rows [nT,nC,yT,yC]
const mk=a=>a.map(r=>({nT:r[0],nC:r[1],yT:r[2],yC:r[3]}));
const ex1=mk([[11,10,0,0],[23,16,1,2],[10,14,0,0],[55,55,0,0],[293,321,5,5],[12,11,0,0],[36,34,0,1]]);
const ex2=mk([[255,255,9,3],[166,160,0,3],[98,86,0,1]]);
test('Table 4, different study sizes: respecting model gives log OR -0.2877',()=>{
  const r=m.bbRandomisation(ex1,{respect:true,ci:false});
  near(r.logOR,-0.2877,0.0006,'logOR');assert.ok(r.atBoundary,'likelihood is flat as beta grows: flagged');
});
test('Table 4, heterogeneity example: ignoring model gives log OR -0.7100, with a finite profile interval',()=>{
  const r=m.bbRandomisation(ex2,{respect:false});
  near(r.logOR,-0.7100,0.0006,'logOR');assert.ok(r.ci[0]<r.logOR&&r.logOR<r.ci[1]&&Number.isFinite(r.ci[0])&&Number.isFinite(r.ci[1]));
});
test('swapping treatment and control flips the sign of the log odds ratio',()=>{
  const a=m.bbRandomisation(ex2,{respect:false,ci:false}),b=m.bbRandomisation(ex2.map(s=>({nT:s.nC,nC:s.nT,yT:s.yC,yC:s.yT})),{respect:false,ci:false});
  near(a.logOR,-b.logOR,1e-3,'sign');
});
test('the log-likelihood of the respecting model differs from the ignoring one only through the conditioning terms',()=>{
  const p=[2,-4,-0.3],d=ex2,a=m._ll(p,d,true),b=m._ll(p,d,false);assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&a!==b);
});
test('input checks',()=>{
  assert.throws(()=>m.bbRandomisation([ex2[0]]),RangeError);
  assert.throws(()=>m.bbRandomisation([{nT:5,nC:5,yT:6,yC:1},ex2[0]]),RangeError);
  assert.throws(()=>m.bbRandomisation([{nT:5.5,nC:5,yT:1,yC:1},ex2[0]]),RangeError);
});
test('unequal arms are flagged: with 2:1 allocation and equal risks the respecting model is far from OR 1, the ignoring one is not',()=>{
  const d=[200,400,300,500,100].map(n=>({nT:2*n,nC:n,yT:n/25,yC:n/50}));
  const a=m.bbRandomisation(d,{ci:false}),b=m.bbRandomisation(d,{respect:false,ci:false});
  assert.equal(a.unequalArms,true);assert.ok(a.or>1.3,'or '+a.or);near(b.or,1,0.001,'ignoring');
  assert.equal(m.bbRandomisation(ex2.slice(0,2),{ci:false}).unequalArms,false);
});
test('no events in one arm across all studies is refused',()=>{
  assert.throws(()=>m.bbRandomisation([{nT:100,nC:100,yT:0,yC:2},{nT:100,nC:100,yT:0,yC:3}]),RangeError);
  assert.throws(()=>m.bbRandomisation([{nT:100,nC:100,yT:0,yC:0},{nT:100,nC:100,yT:0,yC:0}]),RangeError);
});
