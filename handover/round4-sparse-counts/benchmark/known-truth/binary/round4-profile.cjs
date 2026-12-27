'use strict';
// Read-only adapter to the existing likelihood, with constrained nuisance optimization.
const fs=require('fs'),path=require('path'),{round3,used}=require('./round4-mh.cjs');
const BB=require('../../../shared/beta-binomial-ma.js');
const original=fs.readFileSync(path.join(__dirname,'../../../shared/rare-events-glmm.js'),'utf8');
function compile(nodes,fast=false){
 let src=original;
 function once(a,b){if(src.split(a).length!==2)throw Error('GLMM source contract changed: '+a);src=src.replace(a,b);}
 once('var api = {','var api = { _minimise:minimise, _totalObj:totalObj, _cmelPrep:cmelPrep,');
 once('var tried = 0, accepted = false, maxStep = 0;',
 'if(opts && opts.fixed) for(var ix of opts.fixed){r.G[ix]=0;for(var jx=0;jx<P;jx++){r.A[ix][jx]=0;r.A[jx][ix]=0;}r.A[ix][ix]=1;for(var bx of r.B)bx[ix]=0;}\nvar tried = 0, accepted = false, maxStep = 0;');
 if(nodes!==128)once('var GH_CMEL = gaussHermite(128);','var GH_CMEL = gaussHermite('+nodes+');');
 if(fast){src=src.replace('maxStep < 1e-10','maxStep < 1e-7');const start=src.indexOf('  function fnch(st, x) {'),end=src.indexOf('  // -log of one study',start);if(start<0||end<0)throw Error('conditional density source contract changed');src=src.slice(0,start)+"  function fnch(st,x){\n var n=st.lc.length;if(n===1)return {ll:0,d1:0,d2:0};\n if(!st.ratios){st.ratios=[];for(var j=0;j<n-1;j++)st.ratios[j]=Math.exp(st.lc[j+1]-st.lc[j]);}\n var ex=Math.exp(x),lo=0,hi=n-1;\n while(lo<hi){var mid=(lo+hi)>>1;if(st.ratios[mid]*ex>=1)lo=mid+1;else hi=mid;}\n var mode=lo,S0=1,S1=0,S2=0,w=1;\n for(var j=mode+1;j<n;j++){w*=st.ratios[j-1]*ex;var d=j-mode;S0+=w;S1+=w*d;S2+=w*d*d;}\n w=1;for(var j=mode-1;j>=0;j--){w/=st.ratios[j]*ex;var d=j-mode;S0+=w;S1+=w*d;S2+=w*d*d;}\n var shift=S1/S0,mean=st.lo+mode+shift,vr=Math.max(0,S2/S0-shift*shift);\n return {ll:st.lc[st.a-st.lo]-st.lc[mode]+(st.a-st.lo-mode)*x-Math.log(S0),d1:st.a-mean,d2:-vr};\n }\n"+src.slice(end);}
 const mod={exports:{}};new Function('module',src)(mod);return mod.exports;
}
const GL=compile(128,true),fullGL=compile(128),CHI=3.841458820694124;
function digamma(x){let a=0;while(x<12){a-=1/x;x++;}const v=1/(x*x);return a+Math.log(x)-.5/x-v*(1/12-v*(1/120-v*(1/252-v/240)));}
// Normal location/scale reference only, not an exact GLMM Bartlett or Skovgaard correction.
const bartlett=k=>k*(digamma(k/2)-digamma((k-1)/2));
const glRows=rows=>rows.map(r=>({events_T:r.e1,n_T:r.n1,events_C:r.e0,n_C:r.n0}));
function fallback(rows){
 const u=used(rows);if(!u.length)throw Error('no informative studies');
 if(u.length===1||u.every(r=>!r.e1)||u.every(r=>!r.e0))return {...round3(rows),fallback:'round3: one informative study or separated arms'};
 return null;
}
function profiles(rows,model,full=false){
 const back=fallback(rows);if(back)return {plain:back,bartlett:back};
 const gl=full?fullGL:GL,gr=glRows(rows),pr=gl.prepare(gr),fit=gl.fitModel(model,gr);
 if(!fit.ok)throw Error(fit.error);
 const cm=model==='CM.EL',sts=cm?pr.studies.map(gl._cmelPrep):pr.studies,ti=cm?0:1,vi=1-ti;
 const gp=cm?[fit.theta,Math.sqrt(fit.tau2)]:fit.params.slice(0,2),sps=cm?null:fit.params.slice(2);
 const base=gl._totalObj(model,sts,gp,sps),factor=cm?2:1,cache=new Map();
 function at(theta){
  if(cache.has(theta))return cache.get(theta).lr;
  let best=null,warm={gp,sps},distance=Infinity;
  for(const [th,c]of cache){if(Math.abs(th-theta)<distance){warm=c.fit;distance=Math.abs(th-theta);}}
  const starts=[{tau:warm.gp[vi]||.5,sp:warm.sps},{tau:0,sp:warm.sps},{tau:.5,sp:sps}];
  // Always compare the likelihood at a positive variance with the zero-variance boundary.
  for(const {tau,sp}of starts){
   const start=warm.gp.slice();start[ti]=theta;start[vi]=tau;
   const f=gl._minimise(model,sts,start,sp,{fixed:tau===0?[ti,vi]:[ti]});
   if(f.conv&&Number.isFinite(f.f)&&(!best||f.f<best.f))best=f;
  }
  if(!best)throw Error('profile nuisance optimisation failed');
  if(best.f<base-1e-5)throw Error('profile found a better global optimum');
  const lr=Math.max(0,factor*(best.f-base));cache.set(theta,{lr,fit:best});return lr;
 }
 function bound(sign,cut){
  let a=0,fa=-cut,b=Math.max(.1,fit.se_theta),fb;
  while(b<=32){fb=at(fit.theta+sign*b)-cut;if(fb>=0)break;a=b;fa=fb;b*=1.8;}
  if(b>32)throw Error('profile interval did not close');
  let side=0;
  for(let i=0;i<50;i++){
   let x=(a*fb-b*fa)/(fb-fa);if(!(x>a&&x<b))x=(a+b)/2;
   const fx=at(fit.theta+sign*x)-cut;
   if(Math.abs(fx)<1e-6||b-a<1e-6)return fit.theta+sign*x;
   if(fx<0){a=x;fa=fx;if(side===1)fb/=2;side=1;}else{b=x;fb=fx;if(side===-1)fa/=2;side=-1;}
  }
  throw Error('profile endpoint failed tolerance');
 }
 const out={};
 for(const [n,cut]of [['plain',CHI],['bartlett',CHI*bartlett(pr.k)]]){
  try{out[n]={est:fit.theta,lo:bound(-1,cut),hi:bound(1,cut)};}catch(e){out[n]=null;out[n+'Error']=e.message;}
 }

 return out;
}
function beta(rows){
 const back=fallback(rows);if(back)return back;const f=BB.fit(glRows(rows));
 if(!f.ok||!f.profile||f.profile.failed)throw Error(f.error||'beta-binomial profile failed');
 return {est:f.theta,lo:f.profile.lo,hi:f.profile.hi};
}
module.exports={profiles,beta,bartlett,GL,fullGL};
