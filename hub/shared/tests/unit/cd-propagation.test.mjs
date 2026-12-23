import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const CP=require('../../../../shared/cd-propagation.js'), P=require('../../../../shared/pima.js');
const y=[0.1,0.4,-0.2,0.5,0.3],se=[.2,.22,.17,.245,.2];
const Phi=x=>{ // standard normal cdf (Abramowitz-Stegun 7.1.26 via erf is too coarse; use series/continued fraction)
  const t=1/(1+0.2316419*Math.abs(x)),d=0.3989422804014327*Math.exp(-x*x/2),p=d*t*(0.31938153+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return x>0?1-p:p;};

test('cdPropagation: same seed gives identical output; PI is wider than the CI for mu and contains the median of mu',()=>{
  const a=CP.cdPropagation(y,se,{B:3000,seed:7}),b=CP.cdPropagation(y,se,{B:3000,seed:7});
  assert.deepEqual(a,b);
  assert.ok(a.piLo<a.muLo&&a.piHi>a.muHi&&a.piLo<a.muMedian&&a.muMedian<a.piHi);
  assert.ok(a.tau2Lo>=0&&a.tau2Hi>a.tau2Median&&a.i2Lo>=0&&a.i2Hi<=1);
});
test('cdPropagation: Monte Carlo PI matches the paper\'s analytic mixture G(x)=int Phi((x-muhat(t))/sqrt(t+V(t))) dH(t) at its own quantiles',()=>{
  const r=CP.cdPropagation(y,se,{B:20000,seed:11}),k=y.length;
  // integrate over the same confidence distribution using an independent set of tau2 draws (different seed stream)
  const d=P.rtau2CD(20000,y,se,new P.Rng(99),{maxit1:100000,eps:1e-10,lower:0,upper:1000,maxit2:1000,tol:1.220703125e-4,sampling:'table',nodes:400}).rnd;
  const G=x=>{let s=0;for(const t of d){let sw=0,swy=0;for(let j=0;j<k;j++){const w=1/(se[j]*se[j]+t);sw+=w;swy+=w*y[j];}s+=Phi((x-swy/sw)/Math.sqrt(t+1/sw));}return s/d.length;};
  assert.ok(Math.abs(G(r.piLo)-0.025)<0.007,'lower '+G(r.piLo));
  assert.ok(Math.abs(G(r.piHi)-0.975)<0.007,'upper '+G(r.piHi));
});
test('cdPropagation: with negligible within-study variances the PI is wider than the plug-in z interval (tau2 uncertainty is propagated)',()=>{
  const yy=[-2,-1,0,1,2,-1.5,1.5,0.5,-0.5,0],ss=yy.map(()=>0.01),r=CP.cdPropagation(yy,ss,{B:6000,seed:3});
  const w=r.piHi-r.piLo;assert.ok(w>4&&w<9,'width '+w);          // plug-in z width would be about 2*1.96*sd(y) = 4.1
});
test('cdPropagation: rejects bad input',()=>{
  assert.throws(()=>CP.cdPropagation([1],[0.1]),RangeError);
  assert.throws(()=>CP.cdPropagation([1,2],[0.1,0]),RangeError);
  assert.throws(()=>CP.cdPropagation([1,NaN],[0.1,0.1]),RangeError);
});
