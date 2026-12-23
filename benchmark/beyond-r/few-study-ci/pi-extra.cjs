// One more PI variant on exactly the same simulated datasets as head2head.cjs (same seeds, same draw order): t(k-1) on the unadjusted REML model SE.
// This is what meta::metagen(prediction=TRUE) reports by default and what the heterogeneity page's "95% PI (model SE + t)" does (there for the chosen tau2 estimator).
// usage: node pi-extra.cjs [--nsim 4000]  ->  pi-extra.json
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../../..'), core=require(path.join(root,'shared/ma-core.js'));
const NSIM=+(process.argv[3]||4000), MU=-0.3;
function rng(seed){let a=seed>>>0;return function(){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function hash(...xs){let h=2166136261;for(const x of xs){const s=String(x);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}h^=124;h=Math.imul(h,16777619);}return h>>>0;}
function mk(r){const nrm=()=>{let u=0;while(u===0)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r());};return {nrm,chisq:df=>{let s=0;for(let i=0;i<df;i++){const z=nrm();s+=z*z;}return s;}};}
const rows=[];
for(const design of ['equal','unequal']) for(const k of [3,4,5,7,10]) for(const I2 of [0,0.3,0.6,0.9,0.97]){
  const vt=design==='equal'?0.04:2/Math.sqrt(20*400), tau2=I2/(1-I2)*vt; let c=0,w=0;
  for(let s=0;s<NSIM;s++){const r=rng(hash(design,k,I2,s)),{nrm,chisq}=mk(r),y=[],v=[];
    for(let i=0;i<k;i++){const n=design==='equal'?50:Math.round(Math.exp(Math.log(20)+r()*(Math.log(400)-Math.log(20))));const se2=(2/n)*chisq(n-1)/(n-1),th=MU+Math.sqrt(tau2)*nrm();y.push(th+Math.sqrt(se2)*nrm());v.push(se2);}
    const thNew=MU+Math.sqrt(tau2)*nrm(), f=core.pool(y,v,{method:'REML'}), sp=Math.sqrt(f.tau2+f.se*f.se), t=core._qt(0.975,k-1);
    w+=2*t*sp; if(f.mu-t*sp<=thNew&&thNew<=f.mu+t*sp)c++;}
  rows.push({design,k,I2,pi:{t_k1_reml_wald:{coverage:+(c/NSIM).toFixed(4),meanWidth:+(w/NSIM).toFixed(4),n:NSIM}}});
}
fs.writeFileSync(path.join(__dirname,'pi-extra.json'),JSON.stringify({nSim:NSIM,rows},null,1)); console.log('ok',rows.length);
