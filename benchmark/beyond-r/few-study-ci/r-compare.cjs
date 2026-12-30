// Same simulated datasets as head2head.cjs (same seeds), pushed through real R in the browser (WebR; metafor + meta) and through AlmMaCore.
// Shows (1) page = R to ~1e-8 for REML/DL Wald, REML+HKSJ and the PIs, (2) coverage of the R default calls on these datasets.
// usage: python3 -m http.server 8109 (from repo root, other terminal), then
//        NODE_PATH=<playwright dir> node r-compare.cjs [--port 8109] [--nds 100] [--out r-comparison.json]
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../../..');
const core=require(path.join(root,'shared/ma-core.js'));
const args=Object.fromEntries(process.argv.slice(2).reduce((a,x,i,arr)=>x.startsWith('--')?a.concat([[x.slice(2),arr[i+1]]]):a,[]));
const PORT=args.port||'8109', NDS=+(args.nds||100), OUT=args.out||path.join(__dirname,'r-comparison.json');
const MU=-0.3, CELLS=[]; for(const design of ['equal','unequal']) for(const k of [3,5,10]) for(const I2 of [0.6,0.9]) CELLS.push({design,k,I2});
function rng(seed){let a=seed>>>0;return function(){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function hash(...xs){let h=2166136261;for(const x of xs){const s=String(x);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}h^=124;h=Math.imul(h,16777619);}return h>>>0;}
function mk(r){const nrm=()=>{let u=0;while(u===0)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r());};return {nrm,chisq:df=>{let s=0;for(let i=0;i<df;i++){const z=nrm();s+=z*z;}return s;}};}
const qt=core._qt, z975=core._qnorm(0.975), data=[];
for(const c of CELLS){const vt=c.design==='equal'?0.04:2/Math.sqrt(20*400), tau2=c.I2/(1-c.I2)*vt;
  for(let s=0;s<NDS;s++){const r=rng(hash(c.design,c.k,c.I2,s)),{nrm,chisq}=mk(r),y=[],v=[];
    for(let i=0;i<c.k;i++){const n=c.design==='equal'?50:Math.round(Math.exp(Math.log(20)+r()*(Math.log(400)-Math.log(20))));const se2=(2/n)*chisq(n-1)/(n-1),th=MU+Math.sqrt(tau2)*nrm();y.push(th+Math.sqrt(se2)*nrm());v.push(se2);}
    const thNew=MU+Math.sqrt(tau2)*nrm();
    const F=(m,o)=>core.pool(y,v,Object.assign({method:m},o)),reml=F('REML'),dl=F('DL'),rh=F('REML',{knha:true}),sp=Math.sqrt(reml.tau2+reml.se**2);
    const pk=core.predictionInterval({mu:rh.mu,se:rh.se,tau2:rh.tau2,k:c.k},0.95);
    data.push({cell:c,y,v,thNew,page:{reml:[reml.ciLo,reml.ciHi],dl:[dl.ciLo,dl.ciHi],hksj:[rh.ciLo,rh.ciHi],piZ:[reml.mu-z975*sp,reml.mu+z975*sp],piTk1:[pk.lo,pk.hi]}});}}
const num=x=>Number(x).toPrecision(17), vec=a=>'c('+a.map(num).join(',')+')';
const script=`suppressPackageStartupMessages({library(metafor);library(meta)})
ctl <- list(threshold=1e-10, maxiter=1000)
Y <- list(${data.map(d=>vec(d.y)).join(',')}); V <- list(${data.map(d=>vec(d.v)).join(',')})
for (i in seq_along(Y)) {
  y <- Y[[i]]; v <- V[[i]]
  a <- rma(y, v, method="REML", control=ctl); pa <- predict(a)
  b <- rma(y, v, method="REML", test="knha", control=ctl); pb <- predict(b)
  d <- rma(y, v, method="DL")
  m1 <- metagen(TE=y, seTE=sqrt(v), common=FALSE, random=TRUE, method.tau="REML", prediction=TRUE, control=ctl)
  m2 <- metagen(TE=y, seTE=sqrt(v), common=FALSE, random=TRUE, method.tau="REML", method.random.ci="HK", prediction=TRUE, control=ctl)
  cat(sprintf("R|%d|%s\\n", i, paste(sprintf("%.15g", c(a$ci.lb,a$ci.ub,b$ci.lb,b$ci.ub,d$ci.lb,d$ci.ub,pa$pi.lb,pa$pi.ub,pb$pi.lb,pb$pi.ub,m1$lower.random,m1$upper.random,m1$lower.predict,m1$upper.predict,m2$lower.random,m2$upper.random,m2$lower.predict,m2$upper.predict)), collapse=" ")))
}
cat(sprintf("VERSIONS|metafor %s|meta %s\\n", as.character(packageVersion("metafor")), as.character(packageVersion("meta"))))`;
(async()=>{
  const {chromium}=require('playwright'); const b=await chromium.launch(), p=await b.newPage();
  await p.goto('http://localhost:'+PORT+'/analyse-my-data/index.html');
  const r=await p.evaluate(async s=>await window.AlmWebR.runR({script:s,packages:['metafor','meta']}),script); await b.close();
  if(!r.ok){console.error('WebR failed',r.error);process.exit(1);}
  const rows=r.stdout.split('\n').filter(l=>l.startsWith('R|')).map(l=>l.split('|')[2].trim().split(/\s+/).map(Number)), ver=(r.stdout.match(/VERSIONS\|(.*)/)||[])[1];
  if(rows.length!==data.length) throw new Error('R returned '+rows.length+' of '+data.length);
  const names=['rma default CI (z) vs page REML Wald','rma knha CI vs page REML+HKSJ','rma DL CI vs page DL Wald','metafor predict() default PI vs page z-based PI','metafor predict(knha) PI vs page t(k-1) PI','meta metagen default CI vs page REML Wald','meta metagen default PI vs page t(k-1) on REML Wald se','meta metagen HK CI vs page REML+HKSJ','meta metagen HK PI vs page t(k-1) HKSJ','meta metagen HK PI vs page t(k-1) on REML Wald se'];
  const worst=names.map(()=>0), pick=(d,w)=>w; let metaPiIsWhat='';
  const pageOf=(d)=>({0:d.page.reml,1:d.page.hksj,2:d.page.dl,3:d.page.piZ,4:d.page.piTk1,5:d.page.reml,6:null,7:d.page.hksj,8:d.page.piTk1,9:null});
  const R_IDX=[[0,1],[2,3],[4,5],[6,7],[8,9],[10,11],[12,13],[14,15],[16,17],[16,17]];
  // metagen default PI: t(k-1) on REML Wald se (meta's method.predict "V"): compute
  const metaDefaultPi=d=>{const k=d.y.length,f=core.pool(d.y,d.v,{method:'REML'}),sp=Math.sqrt(f.tau2+f.se**2),t=qt(0.975,k-1);return [f.mu-t*sp,f.mu+t*sp];};
  data.forEach((d,i)=>{const R=rows[i],P=pageOf(d);R_IDX.forEach(([lo,hi],j)=>{const pg=(j===6||j===9)?metaDefaultPi(d):P[j];worst[j]=Math.max(worst[j],Math.abs(R[lo]-pg[0]),Math.abs(R[hi]-pg[1]));});});
  // coverage of the R default calls on the same datasets, by cell
  const cells={};
  data.forEach((d,i)=>{const R=rows[i],key=d.cell.design+' k='+d.cell.k+' I2='+d.cell.I2,c=cells[key]||(cells[key]={n:0,rmaDefaultCI:0,rmaKnhaCI:0,metafor_predict_default_PI:0,metafor_predict_knha_PI:0,meta_default_PI:0});
    const hit=(lo,hi,t)=>lo<=t&&t<=hi?1:0;c.n++;c.rmaDefaultCI+=hit(R[0],R[1],MU);c.rmaKnhaCI+=hit(R[2],R[3],MU);c.metafor_predict_default_PI+=hit(R[6],R[7],d.thNew);c.metafor_predict_knha_PI+=hit(R[8],R[9],d.thNew);c.meta_default_PI+=hit(R[12],R[13],d.thNew);});
  const out={versions:ver,nDatasets:data.length,perCell:NDS,maxAbsDiff:Object.fromEntries(names.map((n,i)=>[n,worst[i]])),rCoverageOnTheseDatasets:Object.fromEntries(Object.entries(cells).map(([k,c])=>[k,{n:c.n,rma_default_CI:c.rmaDefaultCI/c.n,rma_knha_CI:c.rmaKnhaCI/c.n,metafor_predict_default_PI:c.metafor_predict_default_PI/c.n,metafor_predict_knha_PI:c.metafor_predict_knha_PI/c.n,meta_default_PI:c.meta_default_PI/c.n}]))};
  fs.writeFileSync(OUT,JSON.stringify(out,null,1)); console.log(JSON.stringify(out.maxAbsDiff,null,1),ver);
})();
