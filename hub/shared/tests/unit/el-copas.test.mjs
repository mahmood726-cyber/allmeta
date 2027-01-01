import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/el-copas.js');
const near=(a,b,t,msg)=>assert.ok(Math.abs(a-b)<=t,msg+': '+a+' vs '+b);

// ---- independent brute-force implementation (written separately from the library) ----
function erfBF(x){let s=x,t=x;for(let k=1;k<200;k++){t*=-x*x/k;s+=t/(2*k+1);}return 2/Math.sqrt(Math.PI)*s;}
const PhiBF=(x)=>x<-6?Math.exp(-x*x/2)/(-x)/Math.sqrt(2*Math.PI)*(1-1/(x*x)+3/(x**4)):x>6?1-PhiBF(-x):0.5*(1+erfBF(x/Math.SQRT2));
const lfact=(k)=>{let s=0;for(let i=2;i<=k;i++)s+=Math.log(i);return s;};
function elBF(a){ // lam by bisection on the strictly feasible interval; plain log
  let lo=-Infinity,hi=Infinity;for(const v of a){if(v>0)lo=Math.max(lo,-1/v);if(v<0)hi=Math.min(hi,-1/v);}
  if(!(lo<hi)||!isFinite(lo)||!isFinite(hi))return -Infinity;
  const sc=(l)=>a.reduce((t,v)=>t+v/(1+l*v),0);let L=lo+1e-12,H=hi-1e-12;
  for(let i=0;i<200;i++){const M=(L+H)/2;if(sc(M)>0)L=M;else H=M;}
  const lam=(L+H)/2;return -a.reduce((t,v)=>t+Math.log(1+lam*v),0);
}
function llBF(D,N,al,g1,g2,rho,tau,th){
  let s=lfact(N)-lfact(D.length)-lfact(N-D.length)+(N-D.length)*Math.log(1-al);
  for(const d of D){const v2=tau*tau+d.s*d.s,den=Math.sqrt(1-rho*rho*d.s*d.s/v2),v=(g1+g2/d.s+rho*d.s*(d.theta-th)/v2)/den;
    s+=Math.log(PhiBF(v))-0.5*Math.log(v2)-(d.theta-th)**2/(2*v2);}
  return s+elBF(D.map(d=>PhiBF(g1+g2/d.s)-al));
}
// ---- made-up data: deterministic simulation from the Copas-like model, not from any paper ----
let seed=2024;const U=()=>{seed=(seed*1664525+1013904223)%4294967296;return (seed+0.5)/4294967296;};
const Z=()=>Math.sqrt(-2*Math.log(U()))*Math.cos(2*Math.PI*U());
function gen(N0,g1,g2,th,tau,rho){const out=[];for(let i=0;i<N0;i++){const s=Math.abs(0.25+0.5*Z())+0.05,e=Z(),d=rho*e+Math.sqrt(1-rho*rho)*Z(),t=th+tau*Z()+s*e;if(g1+g2/s+d>0)out.push({theta:+t.toFixed(3),s:+s.toFixed(3)});}return out;}
const D=gen(30,-0.6,0.8,0.4,0.3,0.7);

test('Phi and lgamma are accurate',()=>{near(m.Phi(1.96),0.9750021048517795,1e-12,'Phi');near(m.Phi(-3),0.0013498980316301,1e-12,'Phi-3');near(m.lgamma(5),Math.log(24),1e-10,'lg5');near(m.lgamma(21),lfact(20),1e-9,'lg21');});
test('made-up dataset has a usable size',()=>{assert.ok(D.length>=10&&D.length<=30,String(D.length));});
test('full log-likelihood equals the brute-force value at several parameter points',()=>{
  for(const [N,f,g1,g2,rho,tau,th] of [[D.length+5,0.5,-0.6,0.8,0.5,0.3,0.3],[D.length+12,0.7,-0.6,0.8,-0.3,0.0,0.5],[D.length+30,0.3,-0.4,0.6,0.8,0.5,0.2],[D.length+3,0.6,-0.6,0.8,0.1,0.2,0.4]]){
    const ph=D.map(d=>PhiBF(g1+g2/d.s)),al=Math.min(...ph)+f*(Math.max(...ph)-Math.min(...ph));
    const a=m.fullLogLik(D,N,al,[g1,g2,rho,tau,th]),b=llBF(D,N,al,g1,g2,rho,tau,th);near(a,b,1e-7,'ll');
  }
});
test('conditional log-likelihood equals the brute-force value',()=>{
  const p=[-0.6,0.8,0.4,0.3,0.35];let s=0;
  for(const d of D){const v2=p[3]**2+d.s**2,v=(p[0]+p[1]/d.s+p[2]*d.s*(d.theta-p[4])/v2)/Math.sqrt(1-p[2]**2*d.s**2/v2);s+=Math.log(PhiBF(v))-0.5*Math.log(v2)-(d.theta-p[4])**2/(2*v2)-Math.log(PhiBF(p[0]+p[1]/d.s));}
  near(m.condLogLik(D,p),s,1e-7,'cond');
});
test('maximum over (alpha,rho,tau,theta,N) with gamma12 fixed is not beaten by a brute-force search',()=>{
  const g1=-0.6,g2=0.8,n=D.length,r=m.elCopas(D,{ci:false,gamma12:[g1,g2]});
  const Phis=D.map(d=>PhiBF(g1+g2/d.s)),amin=Math.min(...Phis),amax=Math.max(...Phis);
  const bestN=(al)=>{let b=-Infinity,bn=n;for(let N=n;N<=400;N++){const v=lfact(N)-lfact(n)-lfact(N-n)+(N-n)*Math.log(1-al);if(v>b){b=v;bn=N;}}return {N:bn,v:b};};
  const tot=(al,rho,tau,th)=>{const {N}=bestN(al);return llBF(D,N,al,g1,g2,rho,tau,th);};
  let best={v:-Infinity};
  for(let i=1;i<=10;i++){const al=amin+(amax-amin)*i/11;for(let rho=-0.9;rho<=0.95;rho+=0.2)for(let tau=0;tau<=0.8;tau+=0.2)for(let th=-0.2;th<=1.0;th+=0.15){const v=tot(al,rho,tau,th);if(v>best.v)best={v,al,rho,tau,th};}}
  let sc=[0.05,0.15,0.1,0.08];
  for(let it=0;it<6;it++){for(let k=0;k<1200;k++){const c={al:Math.min(amax-1e-4,Math.max(amin+1e-4,best.al+sc[0]*(U()-.5))),rho:Math.max(-0.999,Math.min(0.999,best.rho+sc[1]*(U()-.5))),tau:Math.max(0,best.tau+sc[2]*(U()-.5)),th:best.th+sc[3]*(U()-.5)};const v=tot(c.al,c.rho,c.tau,c.th);if(v>best.v)best={v,...c};}sc=sc.map(x=>x/2);}
  assert.ok(r.full.logLik>=best.v-1e-6,'library '+r.full.logLik+' below brute force '+best.v);
  assert.ok(r.full.logLik-best.v<0.1,'library '+r.full.logLik+' far above brute force '+best.v);
});
test('conditional and full point estimates of theta, tau, rho agree when gamma12 is held fixed (by construction)',()=>{
  const r=m.elCopas(D,{ci:false,gamma12:[-0.6,0.8]});near(r.full.theta,r.conditional.theta,1e-9,'theta');near(r.full.rho,r.conditional.rho,1e-9,'rho');
});
test('profile intervals contain the estimate, respect N >= n, and are ordered',()=>{
  const r=m.elCopas(D,{gamma12:[-0.6,0.8]});
  for(const k of ['theta','tau','rho','N']){assert.ok(r.ci[k][0]<=r.ci[k][1],k);}
  assert.ok(r.ci.theta[0]<=r.full.theta&&r.full.theta<=r.ci.theta[1]);
  assert.ok(r.ci.N[0]>=D.length-1e-9,'N lower bound '+r.ci.N[0]);
  assert.ok(r.ci.N[0]<=r.full.N&&r.full.N<=r.ci.N[1]);
});
// Premature-birth (prophylactic corticosteroids) data: 14 trials, log odds ratio and precision (1/SE) as printed in Table 3 of
// arXiv:2508.17716 (CC BY 4.0), which reuses Table 1 of Copas & Jackson (2004). Used only as data; see validation/el-copas/RESULTS.md.
const prec=[1.57,1.07,1.71,2.72,1.98,1.88,2.11,1.48,1.10,0.60,1.47,2.00,3.90,4.56];
const lor=[-1.55,-1.49,-1.33,-0.35,-0.19,-0.43,-0.61,-0.97,-1.64,-1.19,-0.28,0.03,-0.06,-0.54];
const P=lor.map((t,i)=>({theta:t,s:1/prec[i]}));
test('premature-birth data with s = 1/precision: the UNADJUSTED fixed-effect log OR is the -0.476 that Table 3 prints (data-convention check only)',()=>{
  const sw=P.reduce((a,d)=>a+1/(d.s*d.s),0),fe=P.reduce((a,d)=>a+d.theta/(d.s*d.s),0)/sw;
  near(fe,-0.476,0.0005,'fixed-effect');
});
test('premature-birth data: estimates run and are finite; paper-printed rho, N and intervals are NOT asserted (not reproduced)',()=>{
  const r=m.elCopas(P,{ci:false});
  for(const v of [r.full.theta,r.full.tau,r.full.rho,r.full.N,r.conditional.N])assert.ok(Number.isFinite(v));
  assert.ok(r.full.N>=P.length-1e-9);
});
test('refuses bad input',()=>{
  assert.throws(()=>m.elCopas(D.slice(0,3)),RangeError);
  assert.throws(()=>m.elCopas(D.map(d=>({theta:d.theta,s:0}))),RangeError);
  assert.throws(()=>m.elCopas(D,{level:95}),RangeError);
  assert.throws(()=>m.elCopas(D,{gamma12:[1]}),RangeError);
});
