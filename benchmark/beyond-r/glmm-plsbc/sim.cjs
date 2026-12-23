// Coverage and width of 95% CIs for the pooled logit proportion with few studies (Hanada-Sugimoto PLSBC vs Wald GLMM, PL, and logit-normal REML+HKSJ).
// usage: node sim.cjs --k 3,5,10 --tau 0.3,0.7,1.2 --nsim 500 --out f.json
// DGM: x_i ~ Bin(n_i, expit(b + tau*u_i)), b = logit(p), p = 0.15 by default (--p), n_i log-uniform on [20, 200]; target b. A study set with all-zero or all-n events, or with no ML fit, is counted as a failure of that method and excluded from its denominator (reported).
const fs=require('fs'),path=require('path'),root=path.resolve(__dirname,'../../..');
const core=require(path.join(root,'shared/ma-core.js')),G=require(path.join(root,'proportion-ma/glmm-browser.js')),L=require(path.join(root,'shared/glmm-plsbc.js'));
const args=Object.fromEntries(process.argv.slice(2).reduce((a,x,i,arr)=>x.startsWith('--')?a.concat([[x.slice(2),arr[i+1]]]):a,[]));
const KS=(args.k||'3,5,10').split(',').map(Number),TAUS=(args.tau||'0.3,0.7,1.2').split(',').map(Number),NSIM=+(args.nsim||500),out=args.out||path.join(__dirname,'out/glmm.json');
function rng(seed){let a=seed>>>0;return function(){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function hash(...xs){let h=2166136261;for(const x of xs){const s=String(x);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}h^=124;h=Math.imul(h,16777619);}return h>>>0;}
const P0=+(args.p||0.15),B=Math.log(P0/(1-P0)),M=['glmm_wald','pl','plsbc','logit_reml_hksj'],rows=[];
for(const k of KS)for(const tau of TAUS){
  const acc={};for(const m of M)acc[m]={c:0,w:0,n:0,fail:0,inf:0};
  for(let s=0;s<NSIM;s++){
    const r=rng(hash('glmm',k,tau,s)),nrm=()=>{let u=0;while(u===0)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r());};
    const d=[];for(let i=0;i<k;i++){const n=Math.round(Math.exp(Math.log(20)+r()*(Math.log(200)-Math.log(20)))),p=1/(1+Math.exp(-(B+tau*nrm())));let x=0;for(let j=0;j<n;j++)if(r()<p)x++;d.push({x,n});}
    const add=(m,lo,hi)=>{const t=acc[m];if(!isFinite(lo)||!isFinite(hi)){t.inf++;t.n++;t.c++;return;}t.n++;t.w+=hi-lo;if(lo<=B&&B<=hi)t.c++;};
    if(d.every(q=>q.x===0)||d.every(q=>q.x===q.n)){for(const m of M)acc[m].fail++;continue;}
    try{const a=L.plsbc(d,{bartlett:false}),b=L.plsbc(d,{bartlett:true});
      if(a.status!=='ok'){for(const m of ['glmm_wald','pl','plsbc'])acc[m].fail++;}
      else{add('glmm_wald',a.wald.lo,a.wald.hi);add('pl',a.ciLo,a.ciHi);add('plsbc',b.ciLo,b.ciHi);}}
    catch(e){for(const m of ['glmm_wald','pl','plsbc'])acc[m].fail++;}
    const y=d.map(q=>{const a=(q.x===0||q.x===q.n)?0.5:0;return Math.log((q.x+a)/(q.n-q.x+a));}),v=d.map(q=>{const a=(q.x===0||q.x===q.n)?0.5:0;return 1/(q.x+a)+1/(q.n-q.x+a);});
    const p=core.pool(y,v,{method:'REML',knha:true});add('logit_reml_hksj',p.ciLo,p.ciHi);
  }
  const row={k,tau,nSim:NSIM,ci:{}};for(const m of M){const t=acc[m],f=t.n-t.inf;row.ci[m]={coverage:+(t.c/t.n).toFixed(4),meanWidth:f?+(t.w/f).toFixed(4):null,n:t.n,failed:t.fail,infinite:t.inf};}
  rows.push(row);console.log(k,tau,M.map(m=>m+':'+row.ci[m].coverage+'/'+row.ci[m].meanWidth+(row.ci[m].failed?'(f'+row.ci[m].failed+')':'')).join(' '));
  fs.writeFileSync(out,JSON.stringify({args:{KS,TAUS,NSIM},rows},null,1));
}
