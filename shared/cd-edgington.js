/* CD-Edgington random-effects meta-analysis (Kronthaler & Held, arXiv:2510.12301, Monte Carlo algorithm).
 * Edgington's combined p-value function for the mean effect mu, conditional on tau^2, is read as a confidence
 * distribution; it is marginalised over the Q-profile confidence distribution of tau^2 by Monte Carlo:
 *   W ~ chi2(k-1); tau2* solves Q(tau2*) = W (tau2* = 0 when W > Q(0)); U ~ U(0,1); mu* solves pE(mu* | tau2*) = U.
 * Point estimate = mean of mu*; equi-tailed CI = sample quantiles. Seeded generator, so results are reproducible.
 * Independent implementation from the paper's description; no R code was read or ported.
 */
(function(global){
  'use strict';
  function phi(x){ return x>=0?1-upperTail(x):upperTail(-x); } // standard normal CDF, series for |x|<3, continued fraction beyond
  function upperTail(x){ // 1-Phi(x), x>=0
    if(x<3){ // erf(z)=2/sqrt(pi) * sum (-1)^n z^(2n+1)/(n!(2n+1)), z=x/sqrt2
      const z=x/Math.SQRT2; let s=z, tt=z;
      for(let n=1;n<80;n++){tt*=-z*z/n; const add=tt/(2*n+1); s+=add; if(Math.abs(add)<1e-17*Math.abs(s))break;}
      return 0.5*(1-2/Math.sqrt(Math.PI)*s);
    }
    // continued fraction for the upper tail
    let f=0; for(let n=60;n>=1;n--) f=n/(x+f);
    return Math.exp(-x*x/2)/Math.sqrt(2*Math.PI)/(x+f);
  }
  function rng(seed){let a=seed>>>0;return function(){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
  function normal(r){let u=0;while(u===0)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r());}
  function chisq(r,df){let s=0;for(let i=0;i<df;i++){const z=normal(r);s+=z*z;}return s;}
  function irwinHallCDF(s,k){
    if(k>=12) return phi(Math.sqrt(12/k)*(s-k/2));
    if(s<=0) return 0; if(s>=k) return 1;
    let f=1;for(let i=2;i<=k;i++)f*=i;
    let acc=0;for(let j=0;j<=Math.floor(s);j++){let c=1;for(let i=0;i<j;i++)c=c*(k-i)/(i+1);acc+=(j%2?-1:1)*c*Math.pow(s-j,k);}
    return Math.min(1,Math.max(0,acc/f));
  }
  function qGen(y,v,t2){let sw=0,sa=0;for(let i=0;i<y.length;i++){const w=1/(v[i]+t2);sw+=w;sa+=w*y[i];}const mu=sa/sw;let q=0;for(let i=0;i<y.length;i++){const w=1/(v[i]+t2);q+=w*(y[i]-mu)*(y[i]-mu);}return {q,mu};}
  function tau2Draw(y,v,W,q0){
    if(W>=q0) return 0;
    let hi=1;while(qGen(y,v,hi).q>W&&hi<1e12)hi*=2;
    let lo=0;for(let i=0;i<70;i++){const m=(lo+hi)/2;if(qGen(y,v,m).q>W)lo=m;else hi=m;}
    return (lo+hi)/2;
  }
  function pE(y,v,t2,mu){let s=0;for(let i=0;i<y.length;i++)s+=1-phi((y[i]-mu)/Math.sqrt(v[i]+t2));return irwinHallCDF(s,y.length);}
  function muDraw(y,v,t2,u,lo0,hi0){
    let lo=lo0,hi=hi0;for(let i=0;i<60;i++){const m=(lo+hi)/2;if(pE(y,v,t2,m)<u)lo=m;else hi=m;}return (lo+hi)/2;
  }
  function quantile(sorted,p){const h=(sorted.length-1)*p,i=Math.floor(h);return sorted[i]+(h-i)*((sorted[Math.min(i+1,sorted.length-1)])-sorted[i]);}
  // y: effects, v: variances. opts: B (draws, default 10000), seed, level, nullValue
  function cdEdgington(y,v,opts){
    opts=opts||{};const k=y.length;
    if(k<2||v.length!==k) throw RangeError('cdEdgington: need k>=2 effects with matching variances');
    for(let i=0;i<k;i++) if(!isFinite(y[i])||!(v[i]>0)||!isFinite(v[i])) throw RangeError('cdEdgington: effects must be finite and variances positive');
    const B=opts.B||10000, level=opts.level||0.95, r=rng(opts.seed===undefined?20261221:opts.seed);
    const q0=qGen(y,v,0).q;
    let ymin=Math.min(...y),ymax=Math.max(...y);
    const spread=(ymax-ymin)+10*Math.sqrt(Math.max(...v)); // bracket wide enough for tau2 draws up to large values
    const mus=new Float64Array(B), t2s=new Float64Array(B), pred=!!opts.predict, thn=pred?new Float64Array(B):null;
    const r2=pred?rng((opts.seed===undefined?20261221:opts.seed)+7919):null; // separate stream: the mu and tau2 draws are the same with or without predict
    for(let b=0;b<B;b++){
      const W=chisq(r,k-1), t2=tau2Draw(y,v,W,q0);
      // bracket for mu depends on tau2: widen with sqrt(tau2)
      const pad=spread+8*Math.sqrt(t2);
      mus[b]=muDraw(y,v,t2,r(),ymin-pad,ymax+pad); t2s[b]=t2;
      if(pred) thn[b]=mus[b]+Math.sqrt(t2)*normal(r2); // PCD-full: theta_new ~ N(mu*, tau2*) (Kronthaler & Held, arXiv:2510.13216, Sect. 2.5)
    }
    const sorted=Array.from(mus).sort((a,b)=>a-b), ts=Array.from(t2s).sort((a,b)=>a-b);
    let mean=0;for(const m of mus)mean+=m;mean/=B;
    const a=(1-level)/2, nv=opts.nullValue===undefined?0:opts.nullValue;
    let below=0;for(const m of mus)if(m<nv)below++;
    const F0=below/B;
    let piLo,piHi; if(pred){const st=Array.from(thn).sort((a,b)=>a-b); piLo=quantile(st,a); piHi=quantile(st,1-a);}
    return {k,B,piLo,piHi,estimate:mean,median:quantile(sorted,.5),lo:quantile(sorted,a),hi:quantile(sorted,1-a),
      confidenceBelowNull:F0,pValue:Math.min(1,2*Math.min(F0,1-F0)),tau2Median:quantile(ts,.5),
      tau2Lo:quantile(ts,a),tau2Hi:quantile(ts,1-a),seed:opts.seed===undefined?20261221:opts.seed};
  }
  const api={cdEdgington,_irwinHallCDF:irwinHallCDF,_phi:phi,_pE:pE,_qGen:qGen};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  global.AlmCdEdgington=api;
})(typeof window!=='undefined'?window:globalThis);
