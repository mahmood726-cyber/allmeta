// Coverage and width of few-study 95% prediction intervals for a new true effect, k = 3..10 (seeded, pure function of cell + index).
// usage: node sim.cjs --design ns|equal|unequal --k 3,5 --tau2 0.02,0.1 (ns) | --i2 0.3,0.6 (equal/unequal) [--nsim 800] [--b 1500] [--nodes 80] [--edg 0] --out f.json
// design ns: Noma-Schwarzer arXiv:2608.26527 Sect. 4 (mu=0.5, sigma_i^2 = 0.25*chi2_1 truncated to [0.009,0.6], df of the chi-square assumed 1 as in Brockwell and Gordon).
// design equal/unequal: the few-study benchmark of #1277 (mu=-0.3, n per arm 50 or log-uniform 20..400).
// PIs: hts (REML, Wald SE, t_{k-2}; meta default) | hk (REML+HKSJ, t_{k-1}; metafor predict(knha=TRUE)) | z (metafor predict default)
//      | nnf (pimeta boot, Nagashima-Noma-Furukawa) | cdprop (this PR) | edg (Edgington PCD-full, #1277; only with --edg 1)
const fs=require('fs'),path=require('path'),root=path.resolve(__dirname,'../../..');
const core=require(path.join(root,'shared/ma-core.js')),P=require(path.join(root,'shared/pima.js')),CP=require(path.join(root,'shared/cd-propagation.js')),cd=require(path.join(root,'shared/cd-edgington.js'));
const args=Object.fromEntries(process.argv.slice(2).reduce((a,x,i,arr)=>x.startsWith('--')?a.concat([[x.slice(2),arr[i+1]]]):a,[]));
const DESIGN=args.design||'ns',KS=(args.k||'3,5,10').split(',').map(Number),NSIM=+(args.nsim||800),B=+(args.b||1500),NODES=+(args.nodes||80),EDG=+(args.edg||0);
const GRID=(DESIGN==='ns'?(args.tau2||'0.02,0.1,0.2'):(args.i2||'0.3,0.6,0.9')).split(',').map(Number);
const out=args.out||path.join(__dirname,`sim-${DESIGN}-${KS.join('-')}.json`);
function rng(seed){let a=seed>>>0;return function(){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function hash(...xs){let h=2166136261;for(const x of xs){const s=String(x);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}h^=124;h=Math.imul(h,16777619);}return h>>>0;}
const qt=core._qt,z975=core._qnorm(0.975);
const M=['hts','hk','z','nnf','cdprop'].concat(EDG?['edg']:[]);
const rows=[];
for(const k of KS)for(const g of GRID){
  const acc={};for(const m of M)acc[m]={c:0,w:0,n:0,below:0,above:0,inf:0};
  const mu=DESIGN==='ns'?0.5:-0.3, tau2=DESIGN==='ns'?g:(g/(1-g))*(DESIGN==='equal'?0.04:2/Math.sqrt(20*400));
  for(let s=0;s<NSIM;s++){
    const r=rng(hash(DESIGN,k,g,s)),nrm=()=>{let u=0;while(u===0)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r());},chisq=df=>{let a=0;for(let i=0;i<df;i++){const z=nrm();a+=z*z;}return a;};
    const y=[],v=[];
    for(let i=0;i<k;i++){let se2;
      if(DESIGN==='ns')se2=Math.min(0.6,Math.max(0.009,0.25*chisq(1)));
      else{const n=DESIGN==='equal'?50:Math.round(Math.exp(Math.log(20)+r()*(Math.log(400)-Math.log(20))));se2=(2/n)*chisq(n-1)/(n-1);}
      y.push(mu+Math.sqrt(tau2)*nrm()+Math.sqrt(se2)*nrm());v.push(se2);}
    const se=v.map(Math.sqrt),thNew=mu+Math.sqrt(tau2)*nrm();
    const add=(m,lo,hi)=>{const t=acc[m];t.n++;if(!isFinite(lo)||!isFinite(hi)){t.inf++;t.c++;t.w+=NaN;return;}t.w+=hi-lo;if(lo<=thNew&&thNew<=hi)t.c++;else if(thNew<lo)t.below++;else t.above++;};
    const reml=core.pool(y,v,{method:'REML'}),rh=core.pool(y,v,{method:'REML',knha:true});
    const sp=Math.sqrt(reml.tau2+reml.se*reml.se),tq=qt(0.975,k-2);
    if(k>=3)add('hts',reml.mu-tq*sp,reml.mu+tq*sp);
    const pk=core.predictionInterval({mu:rh.mu,se:rh.se,tau2:rh.tau2,k},0.95);add('hk',pk.lo,pk.hi);
    add('z',reml.mu-z975*sp,reml.mu+z975*sp);
    const nn=P.pima(y,se,{method:'boot',B,seed:hash('nnf',DESIGN,k,g,s)&0x7fffffff,nodes:NODES});add('nnf',nn.lpi,nn.upi);
    const cp=CP.cdPropagation(y,se,{B,seed:hash('cp',DESIGN,k,g,s),nodes:NODES});add('cdprop',cp.piLo,cp.piHi);
    if(EDG){const c=cd.cdEdgington(y,v,{B:Math.min(B,600),seed:hash('cd',DESIGN,k,g,s),predict:true});add('edg',c.piLo,c.piHi);}
  }
  const row={design:DESIGN,k,[DESIGN==='ns'?'tau2':'I2']:g,tau2:+tau2.toFixed(5),nSim:NSIM,B,nodes:NODES,pi:{}};
  for(const m of M){const t=acc[m];if(!t.n)continue;const fin=t.n-t.inf;row.pi[m]={coverage:+(t.c/t.n).toFixed(4),meanWidth:fin?+(t.w/fin).toFixed(4):null,missLow:+(t.below/t.n).toFixed(4),missHigh:+(t.above/t.n).toFixed(4),infinite:t.inf,n:t.n};}
  rows.push(row);console.log(DESIGN,k,g,M.map(m=>m+':'+(row.pi[m]?row.pi[m].coverage+'/'+row.pi[m].meanWidth:'-')).join(' '));
  fs.writeFileSync(out,JSON.stringify({args:{DESIGN,NSIM,B,NODES,EDG},rows},null,1));
}
