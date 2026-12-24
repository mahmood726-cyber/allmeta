import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
globalThis.AlmSequentialMA=require('../../../../shared/sequential-ma.js');
const A=require('../../../../shared/anytime-valid.js');
const close=(a,b,tol,w)=>assert.ok(Math.abs(a-b)<=tol,w+': '+a+' vs '+b);
function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const normal=(u)=>{const r=Math.sqrt(-2*Math.log(1-u()));return r*Math.cos(2*Math.PI*u());};

// Independent computation of the mixture e-value by brute-force numerical integration over the prior (no closed form used).
function eByQuadrature(est,V,rho,theta0){
  const sd=1/Math.sqrt(rho), N=200000, lo=theta0-12*sd, hi=theta0+12*sd, h=(hi-lo)/N; let s=0;
  for(let i=0;i<=N;i++){const th=lo+i*h, w=(i===0||i===N)?1:(i%2?4:2);
    const prior=Math.exp(-0.5*rho*(th-theta0)**2)*Math.sqrt(rho/(2*Math.PI));
    const lr=Math.exp(V*(est-theta0)*(th-theta0)-0.5*V*(th-theta0)**2); // likelihood ratio of theta against theta0 for estimate est ~ N(theta, 1/V)
    s+=w*prior*lr;}
  return s*h/3;
}
test('the closed-form e-value equals brute-force integration of the likelihood ratio over the normal prior',()=>{
  for(const [est,V,rho,t0] of [[0.3,100,20,0],[-0.12,750,91.3,0],[0.05,10,3,0.1],[0.4,40,500,0]]) close(Math.exp(A.logE(est,V,rho,t0))/eByQuadrature(est,V,rho,t0),1,1e-6,'e '+[est,V,rho,t0]);
});
test('confidence sequence endpoints are exactly where the e-value equals 1/alpha (inversion is exact)',()=>{
  const rho=40,V=300,est=0.2,hw=A.halfWidth(V,rho,0.05);
  close(Math.exp(A.logE(est,V,rho,est+hw)),20,1e-9,'upper'); close(Math.exp(A.logE(est,V,rho,est-hw)),20,1e-9,'lower');
});
test('rho is the minimiser of the boundary width at the planned information (Howard et al. 2021, eq. 16), and the width exceeds the fixed-sample one',()=>{
  let best=1e9,br=0; for(let r=1;r<4000;r+=0.05){const h=A.halfWidth(750,r,0.05); if(h<best){best=h;br=r;}}
  close(A.rhoFor(750,0.05),br,0.1,'rho'); assert.ok(A.halfWidth(750,A.rhoFor(750,0.05),0.05)>1.959964/Math.sqrt(750));
});
test('sequence: single trial, a null-ish and a clear effect; anytime p-value never rises and reject matches the interval excluding theta0',()=>{
  const looks=[{est:0.05,se:0.2},{est:0.12,se:0.14},{est:0.35,se:0.1},{est:0.33,se:0.08}], r=A.sequence(looks,{alpha:0.05,plannedInfo:156});
  assert.equal(r.looks.length,4); r.looks.forEach(l=>assert.equal(l.reject,l.lo>0||l.hi<0));
  for(let i=1;i<4;i++) assert.ok(r.looks[i].anytimeP<=r.looks[i-1].anytimeP+1e-15);
  assert.equal(r.firstReject,r.looks.findIndex(l=>l.reject));
});
test('Ville bound in simulation: 4000 seeded null paths peeked after every trial (30 trials) cross 1/alpha in at most ~5% (naive repeated z tests cross far more)',()=>{
  const u=rng(20261223), K=30, se=0.2, v=se*se, Vp=K/v, rho=A.rhoFor(Vp,0.05); let anyHits=0,naive=0,paths=4000;
  for(let p=0;p<paths;p++){let sw=0,swy=0,hit=false,nv=false;for(let k=0;k<K;k++){const y=normal(u)*se;sw+=1/v;swy+=y/v;const est=swy/sw,V=sw;
    if(A.logE(est,V,rho,0)>=Math.log(20))hit=true; if(Math.abs(est*Math.sqrt(V))>=1.959964)nv=true;}
    if(hit)anyHits++; if(nv)naive++;}
  const a=anyHits/paths,n=naive/paths; assert.ok(a<=0.06,'anytime '+a); assert.ok(n>0.15,'naive '+n);
});
test('refusals: bad SE, empty looks, alpha outside (0,1), non-positive planned information; tau2 option inflates variance as stated',()=>{
  assert.throws(()=>A.sequence([{est:0.1,se:0}]),/positive SE/); assert.throws(()=>A.sequence([]),/non-empty/);
  assert.throws(()=>A.rhoFor(10,1.5),/alpha/); assert.throws(()=>A.rhoFor(0,0.05),/planned/);
  const a=A.cumulative([{y:0.2,v:0.04},{y:0.4,v:0.04}],0), b=A.cumulative([{y:0.2,v:0.04},{y:0.4,v:0.04}],0.06);
  close(a[1].se,Math.sqrt(1/50),1e-12,'se tau0'); close(b[1].se,Math.sqrt(1/(2/0.10)),1e-12,'se tau.06');
});
