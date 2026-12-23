// Head-to-head coverage and width of few-study random-effects intervals, with the mean-effect CI and the prediction interval (PI)
// computed on the SAME simulated datasets.
// usage: node head2head.cjs --k 3,4 [--nsim 1500] [--ncd 300] [--b 500] [--out part.json]
// CI methods: REML+Wald, DL+Wald, REML+HKSJ, REML+HKSJ with max(1,q) floor, PM+HKSJ, DL+HKSJ (AlmMaCore.pool), CD-Edgington (shared/cd-edgington.js, Monte Carlo).
// PI methods: HTS t_(k-2) on REML Wald; AlmMaCore.predictionInterval (t_(k-1)) on REML+HKSJ; z-based on REML Wald (what metafor::predict does);
//             PCD-full predictive distribution (Kronthaler & Held arXiv:2510.13216, Sect. 2.5, Monte Carlo).
// Design: normal true effects, mu = -0.3, within-study variances from n_i per arm (2/n_i * chi2(n_i-1)/(n_i-1)); "equal": n_i = 50; "unequal": n_i log-uniform on [20, 400];
// tau^2 = I2/(1-I2) * v_typ (v_typ = 0.04 equal, 2/sqrt(20*400) unequal). The PI target is a new true effect theta_new ~ N(mu, tau^2).
// Seeds are a pure function of (design, k, I2, simulation index), so cells can be run in separate processes and merged by summarise.cjs.
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../../..');
const core=require(path.join(root,'shared/ma-core.js')), cd=require(path.join(root,'shared/cd-edgington.js'));
const args=Object.fromEntries(process.argv.slice(2).reduce((a,x,i,arr)=>x.startsWith('--')?a.concat([[x.slice(2),arr[i+1]]]):a,[]));
const KS=(args.k||'3,4,5,7,10').split(',').map(Number), NSIM=+(args.nsim||1500), NCD=+(args.ncd||300), B=+(args.b||500);
const out=args.out||path.join(__dirname,'part-'+KS.join('-')+'.json');
const MU=-0.3, I2S=[0,0.3,0.6,0.9,0.97], DESIGNS=['equal','unequal'];
function rng(seed){let a=seed>>>0;return function(){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function hash(...xs){let h=2166136261;for(const x of xs){const s=String(x);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}h^=124;h=Math.imul(h,16777619);}return h>>>0;}
function mk(r){const nrm=()=>{let u=0;while(u===0)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r());};return {nrm,chisq:df=>{let s=0;for(let i=0;i<df;i++){const z=nrm();s+=z*z;}return s;}};}
const qt=core._qt, z975=core._qnorm(0.975);
const CIM=['reml_wald','dl_wald','reml_hksj','reml_hksj_floor','pm_hksj','dl_hksj','cd_edgington'], PIM=['hts_t_k2','core_t_k1_hksj','z_wald','pcd_full'];
const res=[];
for(const design of DESIGNS) for(const k of KS) for(const I2 of I2S){
  const vt=design==='equal'?0.04:2/Math.sqrt(20*400), tau2=I2/(1-I2)*vt;
  const ci={},pi={};for(const m of CIM)ci[m]={c:0,w:0,n:0,wsq:0};for(const m of PIM)pi[m]={c:0,w:0,n:0};
  let nCDdone=0, nCDfail=0;
  for(let s=0;s<NSIM;s++){
    const r=rng(hash(design,k,I2,s)), {nrm,chisq}=mk(r), y=[],v=[];
    for(let i=0;i<k;i++){const n=design==='equal'?50:Math.round(Math.exp(Math.log(20)+r()*(Math.log(400)-Math.log(20))));
      const se2=(2/n)*chisq(n-1)/(n-1), th=MU+Math.sqrt(tau2)*nrm();y.push(th+Math.sqrt(se2)*nrm());v.push(se2);}
    const thNew=MU+Math.sqrt(tau2)*nrm();
    const add=(tab,m,lo,hi,target)=>{const t=tab[m];t.n++;t.w+=hi-lo;if(lo<=target&&target<=hi)t.c++;};
    const F=(m,o)=>core.pool(y,v,Object.assign({method:m},o));
    const reml=F('REML'),dl=F('DL'),rh=F('REML',{knha:true}),rhf=F('REML',{knha:true,knhaFloor:true}),ph=F('PM',{knha:true}),dh=F('DL',{knha:true});
    add(ci,'reml_wald',reml.ciLo,reml.ciHi,MU);add(ci,'dl_wald',dl.ciLo,dl.ciHi,MU);add(ci,'reml_hksj',rh.ciLo,rh.ciHi,MU);add(ci,'reml_hksj_floor',rhf.ciLo,rhf.ciHi,MU);
    add(ci,'pm_hksj',ph.ciLo,ph.ciHi,MU);add(ci,'dl_hksj',dh.ciLo,dh.ciHi,MU);
    // PIs
    if(k>=3){
      const sp=Math.sqrt(reml.tau2+reml.se*reml.se), tq=qt(0.975,k-2);
      add(pi,'hts_t_k2',reml.mu-tq*sp,reml.mu+tq*sp,thNew);
      const pk=core.predictionInterval({mu:rh.mu,se:rh.se,tau2:rh.tau2,k},0.95); add(pi,'core_t_k1_hksj',pk.lo,pk.hi,thNew);
      add(pi,'z_wald',reml.mu-z975*sp,reml.mu+z975*sp,thNew);
    }
    if(s<NCD){
      try{const c=cd.cdEdgington(y,v,{B,seed:hash('cd',design,k,I2,s),predict:true});
        add(ci,'cd_edgington',c.lo,c.hi,MU);add(pi,'pcd_full',c.piLo,c.piHi,thNew);nCDdone++;}catch(e){nCDfail++;}
    }
  }
  const row={design,k,I2,tau2:+tau2.toFixed(5),nSim:NSIM,nCD:nCDdone,cdFailures:nCDfail,B,ci:{},pi:{}};
  for(const m of CIM){const t=ci[m];row.ci[m]={coverage:+(t.c/t.n).toFixed(4),meanWidth:+(t.w/t.n).toFixed(4),n:t.n};}
  for(const m of PIM){const t=pi[m];row.pi[m]={coverage:+(t.c/t.n).toFixed(4),meanWidth:+(t.w/t.n).toFixed(4),n:t.n};}
  res.push(row);console.log(design,k,I2,'CI',CIM.map(m=>m.slice(0,6)+':'+row.ci[m].coverage).join(' '),'| PI',PIM.map(m=>m.slice(0,5)+':'+row.pi[m].coverage).join(' '));
}
fs.writeFileSync(out,JSON.stringify({design:{mu:MU,nsim:NSIM,ncd:NCD,B,I2S,DESIGNS},rows:res},null,1));
