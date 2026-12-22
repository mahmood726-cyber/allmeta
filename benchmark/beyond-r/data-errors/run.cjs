// Seeded-error benchmark for shared/data-checks.js. Clean data: real BCG trials + simulated datasets.
// For each error class one error is planted in one study; it counts as found when a finding names that row.
// usage: node run.cjs [nSim=300] [out=results.json]
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../../..'), D=require(path.join(root,'shared/data-checks.js'));
const nSim=+process.argv[2]||300,out=process.argv[3]||path.join(__dirname,'results.json');
let a=20261222>>>0;const rnd=()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};
const nrm=()=>{let u=0;while(u===0)u=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*rnd());};
const ri=(lo,hi)=>lo+Math.floor(rnd()*(hi-lo+1));
const binom=(n,p)=>{let c=0;for(let i=0;i<n;i++)if(rnd()<p)c++;return c;};
const BCG=[[4,123,11,139],[6,306,29,303],[3,231,11,220],[62,13598,248,12867],[33,5069,47,5808],[180,1541,372,1451],[8,2545,10,629],[505,88391,499,88391],[29,7499,45,7277],[17,1716,65,1665],[186,50634,141,27338],[5,2498,3,2341],[27,16913,29,17854]]
  .map((r,i)=>({label:'BCG'+(i+1),ev1:r[0],n1:r[1],ev0:r[2],n0:r[3]}));
const simBin=()=>{const k=ri(6,25),mu=-0.4+0.3*nrm(),tau=0.3,rows=[];for(let i=0;i<k;i++){const n=ri(40,400),pc=0.05+0.25*rnd(),lo=Math.log(pc/(1-pc))+tau*nrm()*0,th=mu+tau*nrm(),pt=1/(1+Math.exp(-(lo+th)));const n0=Math.max(30,Math.round(n*(0.8+0.4*rnd())));rows.push({label:'S'+i,n1:n,n0:n0,ev1:binom(n,pt),ev0:binom(n0,pc)});}return rows;};
const simCont=()=>{const k=ri(10,20),rows=[];for(let i=0;i<k;i++){const n=ri(20,60),sd=3+nrm()*0.4;const m=(x)=>{const sc=[];let s=0;for(let j=0;j<n;j++){const v=Math.max(0,Math.min(10,Math.round(x+sd*nrm())));sc.push(v);s+=v;}const mean=s/n,sdv=Math.sqrt(sc.reduce((q,v)=>q+(v-mean)**2,0)/(n-1));return [mean,sdv];};const t=m(5.5),c=m(6.2);rows.push({label:'C'+i,n1:n,n0:n,m1:+t[0].toFixed(2),sd1:+t[1].toFixed(2),m0:+c[0].toFixed(2),sd0:+c[1].toFixed(2),integerScale:true});}return rows;};
const simCI=()=>{const k=ri(8,20),rows=[];for(let i=0;i<k;i++){const est=Math.exp(-0.3+0.2*nrm()),se=0.1+0.2*rnd(),lo=est*Math.exp(-1.96*se),hi=est*Math.exp(1.96*se),z=Math.log(est)/se;const p=2*(1-0.5*(1+erf(Math.abs(z)/Math.SQRT2)));rows.push({label:'E'+i,est:+est.toFixed(2),lo:+lo.toFixed(2),hi:+hi.toFixed(2),p:+Math.max(p,0.001).toFixed(3),ratio:true});}return rows;};
function erf(x){const t=1/(1+0.3275911*Math.abs(x)),y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x);return x>=0?y:-y;}
const clone=r=>r.map(x=>({...x}));
const hit=(f,row,codes)=>f.some(x=>(!codes||codes.includes(x.code))&&x.rows.includes(row));
const res={design:{nSim,note:'planted error counts as found when a finding names its row; clean-data row = any finding on a clean dataset'},clean:{},seeded:{}};
function clean(name,type,sets){let any=0,tot=0,codes={};for(const s of sets){const f=D.check(type,s);if(f.length)any++;f.forEach(x=>codes[x.code]=(codes[x.code]||0)+1);tot++;}res.clean[name]={datasets:tot,withAnyFinding:any,rate:+(any/tot).toFixed(3),byCode:codes};}
const sb=Array.from({length:nSim},simBin),sc=Array.from({length:nSim},simCont),se=Array.from({length:nSim},simCI);
clean('BCG real (13 trials)','binary',[BCG]);clean('binary simulated','binary',sb);clean('continuous simulated','continuous',sc);clean('effect+CI simulated','effect-ci',se);
function seed(name,type,sets,mut,codes,inc){let found=0,n=0;for(const s of sets){const d=clone(s),idx=ri(0,d.length-1),m=mut(d,idx);if(m===false)continue;n++;if(hit(D.check(type,d),(m&&m.row)||idx+1,codes))found++;}res.seeded[name]={trials:n,found,rate:+(found/n).toFixed(3)};}
const BCGsets=BCG.map(()=>BCG);
for(const [nm,sets] of [['sim',sb],['BCG',BCGsets]]){
  seed('events>total (events and total swapped) / '+nm,'binary',sets,(d,i)=>{const s=d[i];[s.ev1,s.n1]=[s.n1,s.ev1];},['EVENTS_GT_TOTAL']);
  seed('treatment arm copied into control / '+nm,'binary',sets,(d,i)=>{d[i].ev0=d[i].ev1;d[i].n0=d[i].n1;},['IDENTICAL_ARMS']);
  seed('study entered twice / '+nm,'binary',sets,(d,i)=>{d.push({...d[i],label:'dup'});return {row:d.length};},['DUPLICATE_STUDY']);
  seed('percentage typed as count / '+nm,'binary',sets,(d,i)=>{const s=d[i];s.ev1=+(100*s.ev1/s.n1).toFixed(1);if(s.ev1%1===0)return false;},['FRACTIONAL_COUNT']);
  seed('arms swapped (effect sign flipped) / '+nm,'binary',sets,(d,i)=>{const s=d[i];[s.ev1,s.n1,s.ev0,s.n0]=[s.ev0,s.n0,s.ev1,s.n1];},['ARMS_SWAPPED','EFFECT_OUTLIER']);
  seed('treatment total x10 / '+nm,'binary',sets,(d,i)=>{d[i].n1*=10;},['EFFECT_OUTLIER','ARMS_SWAPPED']);
  seed('treatment events x10 (capped at total) / '+nm,'binary',sets,(d,i)=>{d[i].ev1=Math.min(d[i].n1,d[i].ev1*10);if(d[i].ev1===0)return false;},['EVENTS_GT_TOTAL','EFFECT_OUTLIER','ARMS_SWAPPED']);
}
seed('SE typed as SD (treatment arm)','continuous',sc,(d,i)=>{d[i].sd1=+(d[i].sd1/Math.sqrt(d[i].n1)).toFixed(2);},['SD_TOO_SMALL']);
seed('mean typed with a wrong last digit (+0.03)','continuous',sc,(d,i)=>{d[i].m1=+(d[i].m1+0.03).toFixed(2);},['GRIM']);
seed('upper CI limit mistyped (x1.3)','effect-ci',se,(d,i)=>{d[i].hi=+(d[i].hi*1.3).toFixed(2);},['CI_ASYMMETRIC','P_MISMATCH']);
seed('p value mistyped (x5, capped)','effect-ci',se,(d,i)=>{d[i].p=+Math.min(0.99,d[i].p*5+0.02).toFixed(3);},['P_MISMATCH']);
// theoretical GRIM power for these sims: a random 2-decimal mean is achievable with probability n/100 for n<100
const ns=sc.flatMap(s=>s.map(x=>x.n1));res.grimExpectedDetection=+(1-ns.reduce((a,b)=>a+b,0)/ns.length/100).toFixed(3);
fs.writeFileSync(out,JSON.stringify(res,null,1));console.log(JSON.stringify(res,null,1));
