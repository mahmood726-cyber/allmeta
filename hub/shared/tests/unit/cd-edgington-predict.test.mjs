import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const cd=require('../../../../shared/cd-edgington.js');
const y=[0.1,0.4,-0.2,0.5,0.3],v=[.04,.05,.03,.06,.04];

test('predict:true adds a prediction interval and leaves the mean-effect CI and tau2 draws exactly as without it',()=>{
  const a=cd.cdEdgington(y,v,{B:2000,seed:5}), b=cd.cdEdgington(y,v,{B:2000,seed:5,predict:true});
  assert.equal(a.piLo,undefined); assert.ok(Number.isFinite(b.piLo)&&Number.isFinite(b.piHi));
  for(const key of ['lo','hi','estimate','median','tau2Median','tau2Lo','tau2Hi']) assert.equal(a[key],b[key],key);
  assert.ok(b.piLo<b.lo&&b.piHi>b.hi,'a prediction interval is wider than the CI for the mean');
});
test('PCD-full prediction interval reaches near-nominal coverage for a future effect (k=6, tau2=0.05, 300 seeded simulations)',()=>{
  let s=12345; const rnd=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};
  const nrm=()=>{let u=0;while(u===0)u=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*rnd());};
  let hit=0; const N=300,k=6,tau=Math.sqrt(0.05);
  for(let i=0;i<N;i++){const yy=[],vv=[];for(let j=0;j<k;j++){const vj=0.02;yy.push(0.2+tau*nrm()+Math.sqrt(vj)*nrm());vv.push(vj);}
    const r=cd.cdEdgington(yy,vv,{B:400,seed:100+i,predict:true}), th=0.2+tau*nrm(); if(r.piLo<=th&&th<=r.piHi)hit++;}
  const cov=hit/N; assert.ok(cov>0.91&&cov<0.99,'coverage '+cov);
});
