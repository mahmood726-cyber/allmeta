import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const B=require('../../../../shared/bartlett-gaussian-re.js');
const root=new URL('../../../../validation/bartlett-gaussian-re/',import.meta.url);
const close=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a) && Math.abs(a-b)<=tol,`${a} vs ${b} (tolerance ${tol})`);
function csv(file) {
  const lines=readFileSync(new URL(file,root),'utf8').trim().split(/\r?\n/).map(s=>s.split(',').map(x=>x.replace(/^"|"$/g,'')));
  return lines.slice(1).map(row=>Object.fromEntries(lines[0].map((key,i)=>[key,row[i]])));
}
const cases=csv('synthetic-cases.csv').map(r=>({...r,y:r.y.split(';').map(Number),v:r.v.split(';').map(Number),mu0:Number(r.mu0)}));
const refs=csv('r-reference.csv');

test('printed closed-form limits: Michael 1+3/(2n), Noma 1+2/n',()=>{
  for(const n of [2,5,10,25]) {
    const c=B.correction(Array(n).fill(0),2);
    close(c.c,1+3/(2*n),1e-14); close(c.noma,1+2/n,1e-14);
    // Approach the printed limit with unequal within-study variances.
    const shrinking=Array.from({length:n},(_,i)=>(i+1)*1e-10);
    close(B.correction(shrinking,2).c,1+3/(2*n),1e-12);
  }
});
test('printed Proposition 1 uses the negative third term and restricted ML weights',()=>{
  const r=B.test(cases[0].y,cases[0].v,0);
  const w=cases[0].v.map(v=>1/(v+r.restricted.tau2));
  const s=p=>w.reduce((a,x)=>a+x**p,0);
  close(r.c,1+2*s(3)/(s(1)*s(2))-s(2)/(2*s(1)**2),1e-12);
  assert.ok(Math.abs(r.c-B.correction(cases[0].v,r.fit.tau2).c)>1e-4);
});
test('8 synthetic cases checked against independent R 4.6.0 LR, ML, c and upper tails',()=>{
  assert.equal(refs.length,8); assert.equal(cases.length,8);
  for(const c of cases) {
    const r=refs.find(r=>r.id===c.id); assert.equal(r.R,'4.6.0');
    const a=B.test(c.y,c.v,c.mu0);
    for(const [actual,key] of [[a.fit.estimate,'mu'],[a.fit.tau2,'tau2'],[a.restricted.tau2,'tau2R'],[a.W,'W'],[a.c,'c'],[a.nomaC,'nomaC'],[a.plain.pValue,'plainP'],[a.bartlett.pValue,'bartlettP'],[a.noma.pValue,'nomaP']]) close(actual,Number(r[key]));
  }
});
test('9 inverted intervals checked against R endpoints and endpoint test probabilities',()=>{
  for(const c of cases.filter(c=>['heterogeneous','equal-variance','log-ratio'].includes(c.id))) {
    const r=refs.find(r=>r.id===c.id);
    for(const method of ['plain','bartlett','noma']) {
      const ci=B.confidenceInterval(c.y,c.v,{method});
      close(ci.lo,Number(r[method+'Lo'])); close(ci.hi,Number(r[method+'Hi']));
      close(B.test(c.y,c.v,ci.lo)[method].pValue,.05,1e-8);
      close(B.test(c.y,c.v,ci.hi)[method].pValue,.05,1e-8);
      assert.ok(ci.lo<ci.estimate && ci.estimate<ci.hi);
    }
  }
});
test('equal-variance ML/LR agree with an analytic calculation independent of the optimizer',()=>{
  const y=[-1.5,-.4,.1,.8,2.1], v=.2, mean=y.reduce((a,b)=>a+b)/y.length;
  const residual=y.reduce((a,b)=>a+(b-mean)**2,0)/y.length;
  const nullResidual=y.reduce((a,b)=>a+b*b,0)/y.length;
  const a=B.test(y,y.map(()=>v),0);
  close(a.fit.estimate,mean,1e-12); close(a.fit.tau2,residual-v,1e-10);
  close(a.W,y.length*Math.log(nullResidual/residual),1e-10);
});
test('boundary fits, zero statistic and small-tau Noma over-correction',()=>{
  const a=B.test([.3,.5,.4,.6,.2],[1,1,1,1,1],0);
  assert.equal(a.fit.tau2,0); assert.equal(a.restricted.tau2,0);
  assert.equal(a.fit.boundary,true); close(a.W,.8,1e-12);
  close(a.c,1.3,1e-12); close(a.nomaC,1.4,1e-12);
  assert.ok(a.noma.statistic<a.bartlett.statistic && a.noma.pValue>a.bartlett.pValue);
  const z=B.test([2,2,2],[.1,.3,1],2);
  close(z.W,0,1e-12); assert.equal(z.bartlett.pValue,1);
});
test('permutation, translation and scale invariance; ratios are supplied on log scale',()=>{
  const {y,v}=cases[0], a=B.test(y,v,.1);
  const reverse=B.test([...y].reverse(),[...v].reverse(),.1);
  close(reverse.W,a.W,1e-10); close(reverse.c,a.c,1e-10);
  for(const scale of [1e-6,1e6]) {
    const b=B.test(y.map(x=>(x+2)*scale),v.map(x=>x*scale*scale),2.1*scale);
    close(b.W,a.W,1e-9); close(b.c,a.c,1e-9);
  }
  const logCase=cases.find(c=>c.id==='log-ratio');
  const ci=B.confidenceInterval(logCase.y,logCase.v);
  assert.ok(Math.exp(ci.lo)>0 && Math.exp(ci.hi)>Math.exp(ci.lo));
  assert.deepEqual(y,cases[0].y); // also explicitly frozen below
  assert.doesNotThrow(()=>B.test(Object.freeze([...y]),Object.freeze([...v]),0));
});
test('bad inputs are refused with clear messages rather than NaN',()=>{
  for(const [y,v] of [[[],[]],[[1],[1]],[[1,2],[1]],[[1,'2'],[1,1]],[[1,NaN],[1,1]],[[1,Infinity],[1,1]],[[1,2],[0,1]],[[1,2],[-1,1]],[[1,2],[Infinity,1]],[[1,2],[null,1]],[[1,2],[1e-40,1]],[[1e308,-1e308],[1,1]]])
    assert.throws(()=>B.test(y,v),/Bartlett Gaussian RE:/);
  assert.throws(()=>B.test([1,2],[1,1],NaN),/null mean/);
  for(const options of [{level:0},{level:1},{level:'0.95'},{method:'REML'},null])
    assert.throws(()=>B.confidenceInterval([1,2],[1,1],options),/Bartlett Gaussian RE:/);
  for(const [v,t] of [[[0,0],0],[[1,1],-1],[[1],0],[[NaN,1],0]])
    assert.throws(()=>B.correction(v,t),/Bartlett Gaussian RE:/);
});
function rng(seed) {let a=seed>>>0; return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
function normal(r) {return Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r());}
function simulation(n,tau2,v,seed,reps=4000) {
  const r=rng(seed), counts={plain:0,bartlett:0,noma:0}; let boundary=0;
  for(let b=0;b<reps;b++) {
    const y=v.map(x=>normal(r)*Math.sqrt(x+tau2)), out=B.test(y,v,0);
    for(const method of Object.keys(counts)) if(out[method].pValue<.05) counts[method]++;
    if(out.restricted.boundary) boundary++;
  }
  const rates=Object.fromEntries(Object.entries(counts).map(([k,x])=>[k,x/reps]));
  return {n,tau2,seed,reps,counts,rates,boundary,threeSigma:3*Math.sqrt(.05*.95/reps)};
}
for(const n of [5,10,25]) test(`seeded type-I error n=${n}, positive tau2, nominal .05 within 3 sigma`,()=>{
  const v=Array.from({length:n},(_,i)=>.02+.06*i/(n-1));
  const s=simulation(n,1,v,260614837+n);
  console.log('SIMULATION '+JSON.stringify(s));
  assert.ok(Math.abs(s.rates.bartlett-.05)<=s.threeSigma,JSON.stringify(s));
});
test('small positive tau2 simulation: Noma over-corrects, boundary approximation is not calibrated',()=>{
  const s=simulation(5,.0001,[1,1,1,1,1],260614838);
  console.log('SMALL_TAU_SIMULATION '+JSON.stringify(s));
  assert.ok(s.rates.noma<.05-s.threeSigma);
  assert.ok(s.rates.noma<s.rates.bartlett && s.rates.bartlett<s.rates.plain);
  assert.ok(s.boundary>2000);
});
