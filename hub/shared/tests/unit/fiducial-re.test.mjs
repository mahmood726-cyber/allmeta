import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/fiducial-re.js');

// Studies read from the forest plots of Duan et al., Res Synth Methods 2025 (Figures 5 and 6): ratio with 95% CI -> log scale.
function logs(rows){const y=[],v=[];for(const [e,l,u] of rows){y.push(Math.log(e));const se=(Math.log(u)-Math.log(l))/(2*1.959964);v.push(se*se);}return [y,v];}
const ex1=logs([[0.44,0.32,0.61],[0.60,0.47,0.77]]);            // belatacept, k = 2
const ex2=logs([[2.14,1.41,3.24],[7.68,1.92,30.76],[3.02,0.97,9.44]]); // sipuleucel-T, k = 3
const ex=Math.exp;

test('normal quantile',()=>{assert.ok(Math.abs(m._normalQuantile(0.975)-1.959964)<1e-5);assert.ok(Math.abs(m._normalQuantile(0.01)+2.326348)<1e-5);});
test('MLE of the normal-normal model: score equations hold',()=>{
  const [y,v]=ex2,f=m._mle(y,v); // at an interior MLE the profile likelihood is flat in tau2; compare with a grid
  for(const t of [0,f.tau2*0.5,f.tau2*2,1,3]){const mu=m._wq(y,v,t).mu;assert.ok(m._ll(y,v,mu,t)<=f.ll+1e-9);}
});
test('fiducial interval, sipuleucel-T (paper Fig 6: 3.01 [0.71, 16.89]); Monte Carlo and rounding of the plotted inputs allowed',()=>{
  const r=m.fiducialCI(ex2[0],ex2[1],{B:60000,seed:3});
  assert.ok(Math.abs(ex(r.lo)-0.71)<0.08,'lo '+ex(r.lo));
  assert.ok(Math.abs(ex(r.hi)-16.89)<2.0,'hi '+ex(r.hi));
  assert.ok(Math.abs(ex(r.mean)-3.01)<0.15,'mean '+ex(r.mean)); // the paper's point estimate agrees with the mean of the draws, not the median
  assert.ok(Math.abs(ex(r.estimate)-2.78)<0.1,'median '+ex(r.estimate));
});
test('small-sample asymptotics, sipuleucel-T: same ballpark as the paper (Asym I 0.68 to 15.20, Asym II 0.80 to 14.46); NOT an exact reproduction',()=>{
  // Bootstrap noise at B = 2000 is about +-0.1 on the lower and +-1.5 on the upper limit; ours sit 0.1-0.25 above the paper's lower limits.
  const r=m.ssaCI(ex2[0],ex2[1],{B:2000,seed:1});
  for(const k of ['mod1','mod2']){const lo=ex(r[k].lo),hi=ex(r[k].hi);assert.ok(lo>0.6&&lo<1.2&&hi>11&&hi<16.5,k+' '+lo+' '+hi);}
});
test('intervals contain the estimate, nest with level, and are reproducible',()=>{
  const [y,v]=ex1,a=m.fiducialCI(y,v,{B:8000,seed:9,level:0.8}),b=m.fiducialCI(y,v,{B:8000,seed:9,level:0.95}),c=m.fiducialCI(y,v,{B:8000,seed:9,level:0.95});
  assert.ok(a.lo<=a.median&&a.median<=a.hi);assert.ok(b.lo<a.lo&&b.hi>a.hi);assert.deepEqual(b,c);
  const s=m.ssaCI(y,v,{B:200,seed:2});assert.ok(s.mod1.lo<s.mle&&s.mle<s.mod1.hi&&s.mod2.lo<s.mle&&s.mle<s.mod2.hi);
});
test('inputs are validated',()=>{
  assert.throws(()=>m.fiducialCI([1],[1]),RangeError);
  assert.throws(()=>m.fiducialCI([1,2],[1,0]),RangeError);
  assert.throws(()=>m.ssaCI([1,2],[1,NaN]),RangeError);
});
test('exact fiducial limits agree with the simulated ones; the k = 2 estimate is the median and does not move with the seed',()=>{
  const near=(a,b,e)=>assert.ok(Math.abs(a-b)<e,a+' '+b);
  for(const [y,v] of [ex1,ex2,[[.1,.5,-.3,.9,.2,.4],[.04,.02,.09,.05,.03,.1]]]){
    const e=m.fiducialExact(y,v),r=m.fiducialCI(y,v,{B:200000,seed:5}),fine=m.fiducialExact(y,v,{n:12000});
    near(e.estimate,r.estimate,.02);near(e.lo,r.lo,.08);near(e.hi,r.hi,.08);near(e.lo,fine.lo,1e-4);near(e.hi,fine.hi,1e-4);
  }
  const e=m.fiducialExact(ex1[0],ex1[1]);near(ex(e.lo),.072,.001);near(ex(e.hi),3.69,.01);
  for(const seed of [1,2,3,4,5,6]){const r=m.fiducialCI(ex1[0],ex1[1],{seed});near(r.estimate,e.estimate,.03);assert.equal(r.mean,null);}
});
