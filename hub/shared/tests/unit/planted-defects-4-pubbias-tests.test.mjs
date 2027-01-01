import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const C=createRequire(import.meta.url)('../../../../pubbias-tests/clustered-selection.js');
const near=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,`${a} versus ${b}`);
// Deterministic artificial effects, with both significance classes and unequal cluster sizes.
const rows=Array.from({length:12},(_,i)=>Array.from({length:2+i%3},(_,j)=>({cluster:`C${i}`,yi:0.3+0.25*Math.sin(i*1.7+j),vi:0.025+0.01*(i%4)}))).flat();
test('PD4 clustered selection: five clusters are accepted and counts distinguish effects from clusters',()=>{
  const d=rows.filter(r=>Number(r.cluster.slice(1))<5), f=C.fit(d);
  assert.equal(f.m,5); assert.equal(f.k,d.length);
  assert.throws(()=>C.fit(d.filter(r=>r.cluster!=='C4')),/At least 5 clusters/);
});
test('PD4 clustered selection: exact one-sided threshold contact is nonsignificant',()=>{
  const cut=1.959963984540054*Math.sqrt(0.04);
  const d=[{cluster:'boundary',yi:cut,vi:0.04},...rows],f=C.fit(d);
  assert.equal(f.d.ns[0],true); assert.equal(f.d.c[0],cut);
});
test('PD4 clustered selection: lambda limits are exponentiated symmetric log-scale normal limits',()=>{
  const f=C.fit(rows),z=1.959963984540054;
  near(Math.log(f.robust.lambda[0]),Math.log(f.lambda)-z*f.se[2]);
  near(Math.log(f.robust.lambda[1]),Math.log(f.lambda)+z*f.se[2]);
  assert.ok(f.robust.lambda[0]<f.lambda && f.lambda<f.robust.lambda[1]);
});
test('PD4 clustered selection: two-stage bootstrap matches explicit sampled rows and type-7 percentiles',()=>{
  const B=23,seed=17,actual=C.bootstrap(rows,{draws:B,seed}).bootstrap;
  // Reconstruct draws as ordinary repeated rows and fit independently from the default starts.
  // This oracle does not call the bootstrap's quantile, weighted optimiser or resampling helpers.
  let state=seed|0;
  const uniform=()=>{state=(state+0x6D2B79F5)|0;let t=Math.imul(state^(state>>>15),1|state);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
  const clusters=[...new Set(rows.map(r=>r.cluster))].map(c=>rows.filter(r=>r.cluster===c)),values={mean:[],tau2:[],lambda:[]};
  for(let b=0;b<B;b++){
    const sampled=[];
    for(let j=0;j<clusters.length;j++){
      const c=clusters[Math.floor(uniform()*clusters.length)];
      for(let i=0;i<c.length;i++) sampled.push({...c[Math.floor(uniform()*c.length)],cluster:`draw${j}`});
    }
    const f=C.fit(sampled);for(const k of Object.keys(values))values[k].push(f[k]);
  }
  assert.equal(actual.draws,B);assert.equal(actual.failed,0);
  const percentile=(a,p)=>{const v=a.slice().sort((a,b)=>a-b),h=(v.length-1)*p,j=Math.floor(h);return v[j]*(1-h+j)+v[Math.min(j+1,v.length-1)]*(h-j);};
  for(const k of Object.keys(values))for(const [i,p] of [[0,0.025],[1,0.975]])near(actual[k][i],percentile(values[k],p));
});
test('PD4 clustered selection: a large-effect penalized fit is stationary for its stated objective',()=>{
  const d=Array.from({length:12},(_,i)=>Array.from({length:3},(_,j)=>({cluster:`C${i}`,yi:3+0.4*Math.sin(i*1.7+j),vi:1+(i%4)*3}))).flat();
  const f=C.fit(d),objective=([mu,logVariance,logLambda])=>{
    const tau2=Math.exp(logVariance),lambda=Math.exp(logLambda),q=logLambda-Math.log(0.5);
    let sum=-(mu**4)/16+logVariance/2-5*Math.exp(logVariance/2)-(q**4)/54;
    for(const r of d){const cut=1.959963984540054*Math.sqrt(r.vi),v=r.vi+tau2;
      sum+=(r.yi<=cut?logLambda:0)-(r.yi-mu)**2/(2*v)-Math.log(v)/2-Math.log(1+(lambda-1)*C.pnorm((cut-mu)/Math.sqrt(v)));
    }return sum;
  };
  for(let j=0;j<3;j++){const a=f.th.slice(),b=f.th.slice(),h=1e-4;a[j]+=h;b[j]-=h;near((objective(a)-objective(b))/(2*h),0);}
});
