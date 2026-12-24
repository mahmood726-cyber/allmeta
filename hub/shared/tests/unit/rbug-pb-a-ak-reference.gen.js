// Generator kept for the record (run from a scratch directory; paths are those of the audit container). Not a test.
const CC = require('/home/user/wt-a-copas/shared/copas-core.js');
function rng(seed){let a=seed>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function rnorm(u){let s=0;for(let i=0;i<12;i++)s+=u();return s-6;} // approx normal, fine for test data
function gen(seed,k,mu,tau,sel){const u=rng(seed);const TE=[],se=[];while(TE.length<k){const s=+(0.05+0.45*u()).toFixed(3);const y=mu+tau*rnorm(u)+s*rnorm(u);const z=y/s;if(sel&&z<1.64&&u()>sel)continue;TE.push(+y.toFixed(3));se.push(s);}return{TE,se};}
function pageFit(TE,se,o){o=o||{};const r=(o.method==='DL'?CC.metaforDL:CC.metaforREML)(TE,se);if(!r.converged)return{refused:'start'};
 return CC.copas(Object.assign({TE:TE,seTE:se,TE_random:r.TE_random,seTE_random:r.seTE_random,tau:r.tau,ngrid:o.ngrid||20},o.extra||{}));}
module.exports={CC,rng,rnorm,gen,pageFit};

const {CC,rng,gen}=require('./lib.js');const fs=require('fs');
const F=require('/home/user/wt-a-copas/HTA/src/engine/frontierMeta.js');const pb=new F.AdvancedPublicationBias();
const P=CC.pnorm;
// independent likelihood: published density ∝ w(z) N(x; mu, s2+t2); normaliser by direct pnorm differences
function nll(X,S,cuts,sym,mu,tau,w){ // cuts ascending on z (sym: on |z|); w length cuts.length+1, last = 1
 let L=0;for(let i=0;i<X.length;i++){const sd=Math.sqrt(S[i]*S[i]+tau*tau);const z=X[i]/S[i];const T=sym?Math.abs(z):z;let c=0;while(c<cuts.length&&T>=cuts[c])c++;
  let N=0;for(let m=0;m<=cuts.length;m++){const lo=m===0?(sym?0:-Infinity):cuts[m-1],hi=m===cuts.length?Infinity:cuts[m];
   const pr=(a,b)=>P((b*S[i]-mu)/sd)-P((a*S[i]-mu)/sd);N+=w[m]*(sym?pr(lo,hi)+pr(-hi,-lo):pr(lo,hi));}
  L+=Math.log(w[c])-0.5*Math.log(2*Math.PI*sd*sd)-(X[i]-mu)**2/(2*sd*sd)-Math.log(N);}
 return -L;}
function nm(f,x0,sc){const n=x0.length;let S=[x0.slice()];for(let i=0;i<n;i++){const x=x0.slice();x[i]+=sc[i];S.push(x);}let Fv=S.map(f);
 for(let it=0;it<6000;it++){const o=Fv.map((v,i)=>i).sort((a,b)=>Fv[a]-Fv[b]);S=o.map(i=>S[i]);Fv=o.map(i=>Fv[i]);if(Math.abs(Fv[n]-Fv[0])<1e-14)break;
  const c=new Array(n).fill(0);for(let i=0;i<n;i++)for(let j=0;j<n;j++)c[j]+=S[i][j]/n;const xr=c.map((v,j)=>2*v-S[n][j]);const fr=f(xr);
  if(fr<Fv[0]){const xe=c.map((v,j)=>3*v-2*S[n][j]);const fe=f(xe);if(fe<fr){S[n]=xe;Fv[n]=fe;}else{S[n]=xr;Fv[n]=fr;}}
  else if(fr<Fv[n-1]){S[n]=xr;Fv[n]=fr;}else{const xc=c.map((v,j)=>0.5*(v+S[n][j]));const fc=f(xc);if(fc<Fv[n]){S[n]=xc;Fv[n]=fc;}else{for(let i=1;i<=n;i++){S[i]=S[i].map((v,j)=>0.5*(v+S[0][j]));Fv[i]=f(S[i]);}}}}
 return{par:S[0],value:Fv[0]};}
const specs=[[41,12,0.2,0.1,0.3],[42,20,0,0.2,0.2],[43,30,0.3,0.15,0.5],[44,45,0.1,0.05,0.15],[45,16,-0.25,0.2,1],[46,60,0.2,0.3,0.25]];
const out=[];let Rs='suppressMessages(library(metafor))\n';
for(const s of specs){const d=gen(...s);for(const sym of [true,false]){
 const r=pb.andrewsKasy(d.TE.map((y,i)=>({effect:y,se:d.se[i]})),{symmetric:sym});
 if(r.refused){out.push({seed:s[0],sym,refused:r.message.slice(0,60)});continue;}
 const cuts=r.zCutoffs,K=cuts.length;const emp=r.relativePublicationProbabilities.map(c=>c.studies===0);const u=rng(5);
 const sd=Math.sqrt(d.TE.reduce((a,x)=>a+x*x,0)/d.TE.length);
 const f=p=>{const w=[];let j=2;for(let m=0;m<K;m++)w.push(emp[m]?0:Math.exp(p[j++]));w.push(1);const v=nll(d.TE,d.se,cuts,sym,p[0],Math.abs(p[1]),w);return Number.isFinite(v)?v:1e300;};
 const nf=emp.slice(0,K).filter(x=>!x).length;let best=null;
 for(let st=0;st<60;st++){const x0=[(u()-0.5)*3*sd,u()*sd*1.5];for(let j=0;j<nf;j++)x0.push((u()-0.5)*6);let b=nm(f,x0,x0.map(()=>0.3));b=nm(f,b.par,x0.map(()=>0.03));
  if(Math.abs(b.par[0])<20*sd&&(!best||b.value<best.value))best=b;}
 const f0=p=>nll(d.TE,d.se,[],false,p[0],Math.abs(p[1]),[1]);let b0=nm(f0,[0.1,0.1],[0.2,0.2]);b0=nm(f0,b0.par,[0.02,0.02]);
 const lrt=2*(b0.value-best.value);
 out.push({seed:s[0],k:s[1],sym,page_mu:r.adjustedEstimate,ref_mu:best.par[0],d_mu:Math.abs(r.adjustedEstimate-best.par[0]),page_tau:r.tau,ref_tau:Math.abs(best.par[1]),page_ll:r.logLik,ref_ll:-best.value,d_ll:r.logLik+best.value,page_lrt:r.selectionTest.statistic,ref_lrt:lrt,df:r.selectionTest.df,empties:emp.filter(Boolean).length,other:r.otherMaxima,unb:r.unboundedDirection,se:r.adjustedSE,seModel:r.fit.seModel.mu});
 if(!sym)Rs+=`yi<-c(${d.TE.join(',')}); sei<-c(${d.se.join(',')})\nr<-tryCatch({f<-rma(yi,sei=sei,method="ML"); s<-suppressWarnings(selmodel(f,type="stepfun",steps=c(.025,.5,.975))); sprintf("s${s[0]} mu=%.8f se=%.6f tau2=%.8f LRT=%.6f LRTp=%.6f delta=%s ll=%.6f", coef(s)$beta[1], s$se[1], s$tau2, s$LRT, s$LRTp, paste(sprintf("%.5f",s$delta),collapse=","), as.numeric(logLik(s)))}, error=function(e) paste("s${s[0]} ERROR",conditionMessage(e)))\ncat(r,"\\n")\n`;
}}
for(const o of out)console.log(JSON.stringify(o));fs.writeFileSync('ak8.R',Rs);fs.writeFileSync('ak8result.json',JSON.stringify(out,null,1));
