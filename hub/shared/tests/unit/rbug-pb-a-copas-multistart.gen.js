// Generator kept for the record (run from a scratch directory; paths are those of the audit container). Not a test.
const CC = require('/home/user/wt-a-copas/shared/copas-core.js');
function rng(seed){let a=seed>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function rnorm(u){let s=0;for(let i=0;i<12;i++)s+=u();return s-6;} // approx normal, fine for test data
function gen(seed,k,mu,tau,sel){const u=rng(seed);const TE=[],se=[];while(TE.length<k){const s=+(0.05+0.45*u()).toFixed(3);const y=mu+tau*rnorm(u)+s*rnorm(u);const z=y/s;if(sel&&z<1.64&&u()>sel)continue;TE.push(+y.toFixed(3));se.push(s);}return{TE,se};}
function pageFit(TE,se,o){o=o||{};const r=(o.method==='DL'?CC.metaforDL:CC.metaforREML)(TE,se);if(!r.converged)return{refused:'start'};
 return CC.copas(Object.assign({TE:TE,seTE:se,TE_random:r.TE_random,seTE_random:r.seTE_random,tau:r.tau,ngrid:o.ngrid||20},o.extra||{}));}
module.exports={CC,rng,rnorm,gen,pageFit};

const {gen}=require('./lib.js');const fs=require('fs');
const specs=[[21,8,0.3,0.15,0.2],[22,12,0.1,0.2,0.3],[23,18,0.25,0.1,0.15],[24,25,0,0.2,0.25],[25,40,0.4,0.3,0.2],[26,10,-0.2,0.1,1],[27,15,0.15,0,0.1],[28,30,0.2,0.25,0.4]];
const D={};let R='suppressMessages({library(meta); library(metasens)})\nv <- function(x) paste(sprintf("%.17g", x), collapse=",")\n';
for(const s of specs){const d=gen(...s);D['s'+s[0]]=d;
R+=`TE <- c(${d.TE.join(',')}); se <- c(${d.se.join(',')})
r <- tryCatch({ m <- metagen(TE, se, method.tau="REML"); w <- character(0); f <- withCallingHandlers(copas(m), warning=function(e){ w <<- c(w, conditionMessage(e)); invokeRestart("muffleWarning")})
 cat("s${s[0]}|adj|", v(c(f$TE.adjust, f$seTE.adjust, f$lower.adjust, f$upper.adjust, f$pval.rsb.adj, f$N.unpubl.adj)), "\\n")
 cat("s${s[0]}|TEslope|", v(f$TE.slope), "\\n"); cat("s${s[0]}|seslope|", v(f$seTE.slope), "\\n"); cat("s${s[0]}|prsb|", v(f$pval.rsb), "\\n")
 cat("s${s[0]}|g0|", v(f$gamma0.slope), "\\n"); cat("s${s[0]}|g1|", v(f$gamma1.slope), "\\n"); cat("s${s[0]}|publ|", v(f$publprob), "\\n"); cat("s${s[0]}|N|", v(f$N.unpubl), "\\n")
 cat("s${s[0]}|warn|", length(w), unique(w), "\\n") }, error=function(e) cat("s${s[0]}|ERROR|", conditionMessage(e), "\\n"))
`;}
fs.writeFileSync('p8data.json',JSON.stringify(D));fs.writeFileSync('p8.R',R);

const {CC,rng,pageFit}=require('./lib.js');const fs=require('fs');
const D=JSON.parse(fs.readFileSync('p8data.json'));const R={};
for(const l of fs.readFileSync('p8.Rout','utf8').split('\n')){const m=l.split('|');if(m.length<3)continue;(R[m[0]]=R[m[0]]||{})[m[1]]=m[2].trim().split(',').map(x=>x==='NA'?NaN:+x);}
function nm(f,x0,scale){ // Nelder-Mead
 const n=x0.length;let S=[x0.slice()];for(let i=0;i<n;i++){const x=x0.slice();x[i]+=scale[i];S.push(x);}let F=S.map(f);
 for(let it=0;it<4000;it++){const o=F.map((v,i)=>i).sort((a,b)=>F[a]-F[b]);S=o.map(i=>S[i]);F=o.map(i=>F[i]);if(Math.abs(F[n]-F[0])<1e-13*(Math.abs(F[0])+1e-13))break;
  const c=new Array(n).fill(0);for(let i=0;i<n;i++)for(let j=0;j<n;j++)c[j]+=S[i][j]/n;const xr=c.map((v,j)=>2*v-S[n][j]);const fr=f(xr);
  if(fr<F[0]){const xe=c.map((v,j)=>3*v-2*S[n][j]);const fe=f(xe);if(fe<fr){S[n]=xe;F[n]=fe;}else{S[n]=xr;F[n]=fr;}}
  else if(fr<F[n-1]){S[n]=xr;F[n]=fr;}else{const xc=c.map((v,j)=>0.5*(v+S[n][j]));const fc=f(xc);if(fc<F[n]){S[n]=xc;F[n]=fc;}else{for(let i=1;i<=n;i++){S[i]=S[i].map((v,j)=>0.5*(v+S[0][j]));F[i]=f(S[i]);}}}}
 let b=0;for(let i=1;i<=n;i++)if(F[i]<F[b])b=i;return{par:S[b],value:F[b]};}
function brute(fn,lo,hi,starts,scale){let best=null;const pen=p=>{for(let i=0;i<p.length;i++)if(p[i]<lo[i]||p[i]>hi[i])return Infinity;const v=fn(p);return Number.isFinite(v)?v:Infinity;};
 for(const s of starts){let r;try{r=CC.optimLBFGSB(fn,null,s,lo,hi);}catch(e){r=null;}
  let cand=r&&Number.isFinite(r.value)?r:{par:s,value:pen(s)};let p=nm(pen,cand.par,scale);if(p.value<cand.value)cand=p;p=nm(pen,cand.par,scale.map(x=>x/10));if(p.value<cand.value)cand=p;
  if(!best||cand.value<best.value)best=cand;}return best;}
const sum=[];
for(const id of Object.keys(D)){const d=D[id],TE=d.TE,se=d.se;const f=pageFit(TE,se);const r=R[id];const u=rng(999);
 const sd=Math.sqrt(TE.reduce((a,x)=>a+(x-f.TE_random)**2,0)/TE.length);const b=f.rho_bound;const rl=f.left?[0,b]:[-b,0];
 const ng=f.gamma0_slope.length;const g3=[],g4=[],te3=[],pg=[];let short3=0,short4=0,max3=0,max4=0;
 for(let i=0;i<ng;i++){const g=[f.gamma0_slope[i],f.gamma1_slope[i]];
  const f3=p=>CC.loglikWithoutBeta(p,g,TE,se),f4=p=>CC.loglikWithBeta(p,g,TE,se);
  const st3=[[f.TE_random,f.rho0,f.tau],f.par_without_beta[i]],st4=[[f.TE_random,f.rho0,f.tau,0],f.par_with_beta[i]];
  for(let s=0;s<40;s++){st3.push([f.TE_random+(u()-0.5)*4*sd,(u()*2-1)*b,u()*2*sd]);st4.push([f.TE_random+(u()-0.5)*4*sd,rl[0]+u()*(rl[1]-rl[0]),u()*2*sd,(u()-0.5)*6]);}
  const b3=brute(f3,[-Infinity,-b,0],[Infinity,b,Infinity],st3,[sd/5,0.1,sd/5]);const b4=brute(f4,[-Infinity,rl[0],0,-Infinity],[Infinity,rl[1],Infinity,Infinity],st4,[sd/5,0.1,sd/5,0.3]);
  g3.push(b3.value);g4.push(b4.value);te3.push(b3.par[0]);pg.push(CC.pchisq1Upper(2*(b3.value-b4.value)));
  const d3=f.loglik1[i]-b3.value,d4=f.loglik2[i]-b4.value;if(d3>1e-6)short3++;if(d4>1e-6)short4++;max3=Math.max(max3,d3);max4=Math.max(max4,d4);}
 // order as page (publprob desc)
 const ord=CC.revOrder(f.publprob_unord);const pgO=ord.map(i=>pg[i]),te3O=ord.map(i=>te3[i]);const selG=CC.adjustSelection(pgO,0.1);
 const o={id,k:TE.length,ng,page_adj:f.TE_adjust,page_se:f.seTE_adjust,page_prsb:f.pval_rsb_adj,page_sel:f.sel_adj,R_adj:r.adj?r.adj[0]:'ERR',R_se:r.adj?r.adj[1]:null,R_prsb:r.adj?r.adj[4]:null,
  R_npts:r.TEslope?r.TEslope.length:null,max_dTEslope_vsR:r.TEslope&&r.TEslope.length===ng?Math.max(...r.TEslope.map((x,i)=>Math.abs(x-f.TE_slope[i]))):'len differs',
  max_dprsb_vsR:r.prsb&&r.prsb.length===ng?Math.max(...r.prsb.map((x,i)=>Math.abs(x-f.pval_rsb[i]))):null,
  glob_sel:selG,glob_adj:selG?te3O[selG-1]:NaN,glob_prsb:selG?pgO[selG-1]:NaN,short3,short4,max3,max4,secondStartBetter:f.rsb_second_start_better,
  conv_slope:f.convergence_slope.join(','),conv_rsb:f.convergence_rsb.join(','),tryf:JSON.stringify(f.optim_try_failures),
  page_prsb_line:f.pval_rsb.map(x=>x.toFixed(4)).join(' '),glob_prsb_line:pgO.map(x=>x.toFixed(4)).join(' '),R_prsb_line:(r.prsb||[]).map(x=>x.toFixed(4)).join(' '),
  page_TE_line:f.TE_slope.map(x=>x.toFixed(4)).join(' '),glob_TE_line:te3O.map(x=>x.toFixed(4)).join(' ')};
 sum.push(o);console.log(JSON.stringify(o,null,0));}
fs.writeFileSync('p8result.json',JSON.stringify(sum,null,1));
