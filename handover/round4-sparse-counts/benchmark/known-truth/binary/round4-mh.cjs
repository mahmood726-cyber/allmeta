'use strict';
const MA=require('../../../shared/ma-core.js'),{METHODS}=require('./methods.cjs');
const Z=1.959963984540054,used=rows=>rows.filter(r=>r.e1+r.e0>0&&r.e1+r.e0<r.n1+r.n0);
function round3(rows){
 const y=[],v=[];
 for(const r of used(rows)){
  let a=r.e1,b=r.n1-a,c=r.e0,d=r.n0-c;
  if(!a||!b||!c||!d){const t=r.n1/(r.n1+r.n0),u=1-t;a+=t;b+=t;c+=u;d+=u;}
  y.push(Math.log(a*d/(b*c)));v.push(1/a+1/b+1/c+1/d);
 }
 if(!y.length)throw Error('no informative studies');
 if(y.length===1)return {est:y[0],lo:y[0]-Z*Math.sqrt(v[0]),hi:y[0]+Z*Math.sqrt(v[0])};
 const f=MA.pool(y,v,{method:'REML',knha:y.length>=3});return {est:f.mu,lo:f.ciLo,hi:f.ciHi};
}
// Constrained binomial means preserving observed total events at the MH log OR.
function fitted(r,theta){
 const m=r.e1+r.e0,odds=Math.exp(theta);let lo=0,hi=1,p0,p1;
 for(let i=0;i<48;i++){p0=(lo+hi)/2;p1=odds*p0/(1-p0+odds*p0);if(r.n0*p0+r.n1*p1>m)hi=p0;else lo=p0;}
 p0=(lo+hi)/2;p1=odds*p0/(1-p0+odds*p0);
 const v=1/(r.n1*p1*(1-p1))+1/(r.n0*p0*(1-p0));return {v,d:(r.e1-r.n1*p1)*v};
}
function prepare(rows){
 const u=used(rows);if(!u.length)throw Error('no informative studies');
 let R=0,S=0;const rs=u.map(r=>{const n=r.n1+r.n0,a=r.e1*(r.n0-r.e0)/n,b=(r.n1-r.e1)*r.e0/n;R+=a;S+=b;return[a,b];});
 if(!(R>0&&S>0))return {fallback:round3(rows)};
 const f=METHODS.mh(rows),est=Math.log(R/S),vMH=((f.hi-f.lo)/(2*Z))**2;
 const z=u.map(r=>fitted(r,est)),df=u.length-1,Q=z.reduce((s,x)=>s+x.d*x.d/x.v,0);
 const sw=z.reduce((s,x)=>s+1/x.v,0),sw2=z.reduce((s,x)=>s+1/(x.v*x.v),0);
 const sandwich=df>0?u.length/df*rs.reduce((s,[a,b])=>s+(a-Math.exp(est)*b)**2,0)/(R*R):vMH;
 return {est,vMH,z,df,Q,sw,sw2,sandwich,k:u.length};
}
function intervals(rows){
 const p=prepare(rows),names=['mh_mult_t','mh_dl_t','mh_pm_t','mh_sandwich_t','mh_sandwich_floor_t','mh_mult_z','mh_pm_z'];
 if(p.fallback)return Object.fromEntries(names.map(n=>[n,{...p.fallback,fallback:'round3-arm-size correction: separated MH sums'}]));
 const {est,vMH,z,df,Q,sw,sw2,sandwich}=p,dl=df>0?Math.max(0,(Q-df)/(sw-sw2/sw)):0;
 let pm=0;
 if(df>0&&Q>df){
  let lo=0,hi=1;const q=t=>z.reduce((s,x)=>s+x.d*x.d/(x.v+t),0);
  while(q(hi)>df&&hi<1e8)hi*=2;if(hi>=1e8)throw Error('PM root not bracketed');
  for(let i=0;i<50;i++){const m=(lo+hi)/2;if(q(m)>df)lo=m;else hi=m;}pm=(lo+hi)/2;
 }
 const mult=vMH*Math.max(1,df>0?Q/df:1),add=t=>vMH+t*sw2/(sw*sw),t=df>0?MA._qt(.975,df):Z;
 const ci=(v,q)=>({est,lo:est-q*Math.sqrt(v),hi:est+q*Math.sqrt(v)});
 return {mh_mult_t:ci(mult,t),mh_dl_t:ci(add(dl),t),mh_pm_t:ci(add(pm),t),mh_sandwich_t:ci(sandwich,t),
 mh_sandwich_floor_t:ci(Math.max(vMH,sandwich),t),mh_mult_z:ci(mult,Z),mh_pm_z:ci(add(pm),Z)};
}
module.exports={round3,used,fitted,prepare,intervals};
