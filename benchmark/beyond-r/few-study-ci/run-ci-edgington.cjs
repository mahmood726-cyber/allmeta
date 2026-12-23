// Coverage of 95% CIs for the mean effect with few studies: REML Wald, REML + HKSJ, CD-Edgington (Monte Carlo).
// Data-generating mechanism follows Kronthaler & Held (arXiv:2510.12301, Sect. 3.1.2), normal true effects, no large studies, n_i = 50.
// usage: node run.cjs [nSim=500] [B=1000] [out=results.json]
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../../..');
const core=require(path.join(root,'shared/ma-core.js')), cd=require(path.join(root,'shared/cd-edgington.js'));
const nSim=+process.argv[2]||500,B=+process.argv[3]||1000,out=process.argv[4]||path.join(__dirname,'results.json');
let a=20261221>>>0;const rnd=()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};
const nrm=()=>{let u=0;while(u===0)u=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*rnd());};
const chisq=df=>{let s=0;for(let i=0;i<df;i++){const z=nrm();s+=z*z;}return s;};
const MU=-0.3,N=50,res=[];
for(const k of [3,5,10]) for(const I2 of [0,0.3,0.6,0.9]){
  const tau2=I2/(1-I2)*(2/N); const acc={reml:[0,0],hksj:[0,0],cd:[0,0]};
  for(let s=0;s<nSim;s++){
    const y=[],v=[];
    for(let i=0;i<k;i++){const se2=(2/N)*chisq(N-1)/(N-1);const th=MU+Math.sqrt(tau2)*nrm();y.push(th+Math.sqrt(2/N)*nrm());v.push(se2);}
    const f=core.pool(y,v,{method:'REML'}), h=core.pool(y,v,{method:'REML',knha:true});
    const c=cd.cdEdgington(y,v,{B,seed:1000+s});
    const upd=(key,lo,hi)=>{if(lo<=MU&&MU<=hi)acc[key][0]++;acc[key][1]+=hi-lo;};
    upd('reml',f.ciLo,f.ciHi);upd('hksj',h.ciLo,h.ciHi);upd('cd',c.lo,c.hi);
  }
  const row={k,I2,nSim,B};for(const key of Object.keys(acc))row[key]={coverage:+(acc[key][0]/nSim).toFixed(3),meanWidth:+(acc[key][1]/nSim).toFixed(3)};
  res.push(row);console.log(JSON.stringify(row));
}
fs.writeFileSync(out,JSON.stringify({design:{mu:MU,n:N,B,nSim,mcseAt95:+Math.sqrt(.95*.05/nSim).toFixed(4)},rows:res},null,1));
