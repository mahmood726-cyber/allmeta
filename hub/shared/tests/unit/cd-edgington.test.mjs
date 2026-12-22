import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/cd-edgington.js');

// Serenoa repens meta-analysis, Table 1 of Kronthaler & Held, arXiv:2510.12301 (nine mean differences).
const y=[-0.23,-1.74,-0.22,0.70,-0.27,-1.30,-0.30,-2.77,-2.18], se=[.59,1.16,.92,1.13,.48,1.37,.44,.48,1.12], v=se.map(x=>x*x);

test('normal CDF and Irwin-Hall CDF are accurate',()=>{
  assert.ok(Math.abs(m._phi(1.96)-0.9750021048517795)<1e-12);
  assert.ok(Math.abs(m._phi(-3.5)-0.00023262907903554)<1e-12);
  assert.ok(Math.abs(m._irwinHallCDF(1.5,3)-0.5)<1e-12);
  assert.ok(Math.abs(m._irwinHallCDF(1,2)-0.5)<1e-12);
  assert.ok(Math.abs(m._irwinHallCDF(0.5,1)-0.5)<1e-12);
});
test('Edgington p-value function is a proper CDF in mu',()=>{
  let prev=0;for(let mu=-6;mu<=4;mu+=0.25){const p=m._pE(y,v,0.8,mu);assert.ok(p>=prev-1e-12&&p>=0&&p<=1);prev=p;}
  assert.ok(m._pE(y,v,0.8,-50)<1e-9&&m._pE(y,v,0.8,50)>1-1e-9);
});
test('CD-Edgington reproduces the published Serenoa example (paper Table 2, MC: -0.83, -1.77 to -0.01, p 0.047)',()=>{
  const r=m.cdEdgington(y,v,{B:60000,seed:7});
  assert.ok(Math.abs(r.estimate-(-0.83))<0.03,'estimate '+r.estimate);
  assert.ok(Math.abs(r.lo-(-1.77))<0.05,'lo '+r.lo);
  assert.ok(Math.abs(r.hi-(-0.01))<0.05,'hi '+r.hi);
  assert.ok(Math.abs(r.confidenceBelowNull-0.98)<0.01,'P(mu<0) '+r.confidenceBelowNull);
  assert.ok(Math.abs(r.pValue-0.047)<0.01,'p '+r.pValue);
});
test('same seed gives identical results; different seed differs slightly',()=>{
  const a=m.cdEdgington(y,v,{B:2000,seed:1}),b=m.cdEdgington(y,v,{B:2000,seed:1}),c=m.cdEdgington(y,v,{B:2000,seed:2});
  assert.deepEqual(a,b);assert.notEqual(a.lo,c.lo);
});
test('with no heterogeneity signal the interval is still finite and contains the mean',()=>{
  const r=m.cdEdgington([0.1,0.1,0.1],[0.04,0.04,0.04],{B:3000,seed:3});
  assert.ok(Number.isFinite(r.lo)&&Number.isFinite(r.hi)&&r.lo<0.1&&r.hi>0.1);
});
test('bad input fails closed',()=>{
  assert.throws(()=>m.cdEdgington([1],[1]),RangeError);
  assert.throws(()=>m.cdEdgington([1,2],[1,0]),RangeError);
  assert.throws(()=>m.cdEdgington([1,NaN],[1,1]),RangeError);
});
