// Unit check for the 3PSM row of "Bias sensitivity comparisons".
// The 3PSM fit follows metafor::selmodel(), which calls R's optim() with a fixed finite-difference step (0.001)
// and a fixed start (log(tau^2 + 0.001)). Those numbers are in the unit of the data, so the same studies entered
// in another unit (every effect and standard error multiplied by a constant) can stop at a different point.
// The shown numbers are kept (they are the ones pinned against metafor). This module refits the same model after
// dividing every effect and standard error by the median standard error, puts that fit back on the entered unit,
// and reports when the two disagree. It reads only; it changes no number on the page.
(function(root){
'use strict';
const REL=0.01; // disagreement worth a note: 1% of the standard error (estimate), 1% (standard error), 1% of the weight (0.01 when the weight is below 1)
function median(a){const s=a.slice().sort((x,y)=>x-y),n=s.length;return n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2;}
function check(P,data,alternative,entered){
 const out={checked:false,differs:false};
 if(!P||!data||!entered||entered.status!=='ok'||!entered.values)return out;
 const te=Array.from(data.te),se=Array.from(data.se),k=te.length,sc=median(se);
 if(!(sc>0)||!Number.isFinite(sc))return out;
 let fit;try{fit=P.compute({te:te.map(y=>y/sc),se:se.map(s=>s/sc)},null,.1,undefined,alternative||'greater').selection;}catch(e){return out;}
 const e=entered.values;out.checked=true;out.scale=sc;out.entered={mu:e.mu,se:e.se,delta:e.delta,tau2:e.tau2,logLik:e.logLik};
 if(!fit||fit.status!=='ok'){out.differs=true;out.refitRefused=true;return out;}
 const r=fit.values;out.standardisedRaw={mu:r.mu,se:r.se,delta:r.delta,tau2:r.tau2,logLik:r.logLik};
 const s=out.standardised={mu:r.mu*sc,se:r.se*sc,delta:r.delta,tau2:r.tau2*sc*sc,logLik:r.logLik-k*Math.log(sc)};
 out.differs=Math.abs(s.mu-e.mu)>REL*e.se||Math.abs(s.se-e.se)>REL*e.se||Math.abs(s.delta-e.delta)>REL*Math.max(1,Math.abs(e.delta));
 return out;
}
const f=x=>String(Number(x.toPrecision(4)));
function message(n){
 if(!n||!n.checked||!n.differs)return '';
 const head='The 3PSM result depends on the unit of the data. ';
 const why=' The fit follows metafor (selmodel), whose search uses fixed step sizes, so the same studies entered in another unit can give another answer. The table shows the fit of the data as entered.';
 if(n.refitRefused)return head+'After dividing every effect and standard error by the median standard error ('+f(n.scale)+'), the same model could not be fitted.'+why+' Treat the 3PSM row with caution.';
 const e=n.entered,s=n.standardised,d=s.logLik-e.logLik;let better='';
 if(Math.abs(d)>1e-6){ // enough decimals for the two numbers to differ as printed
  const dec=Math.min(8,Math.max(1,Math.ceil(-Math.log10(Math.abs(d)))+1)),hi=d>0?s:e,lo=d>0?e:s;
  better=(d>0?' The second fit has the higher log-likelihood (':' The fit shown has the higher log-likelihood (')+hi.logLik.toFixed(dec)+' against '+lo.logLik.toFixed(dec)+')'+(d>0?', so it is closer to the maximum.':'.');
 }
 return head+'As entered: estimate '+f(e.mu)+' (SE '+f(e.se)+'), weight for non-significant studies '+f(e.delta)+'. After dividing every effect and standard error by the median standard error ('+f(n.scale)+') and converting back: estimate '+f(s.mu)+' (SE '+f(s.se)+'), weight '+f(s.delta)+'.'+better+why;
}
root.AlmLimitPlusUnitNote={check,message};
})(typeof globalThis!=='undefined'?globalThis:this);
