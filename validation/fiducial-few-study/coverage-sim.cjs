const m=require('../../shared/fiducial-re.js');
function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function nrm(r){let u=0;while(u===0)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r());}
function chi(r,df){let s=0;for(let i=0;i<df;i++){const z=nrm(r);s+=z*z;}return s;}
const tq={2:12.706,3:4.303,4:3.182,5:2.776,6:2.571};
function hksj(y,v,k){let w=v.map(x=>1/x),sw=w.reduce((a,b)=>a+b),mu=w.reduce((a,x,i)=>a+x*y[i],0)/sw;const Q=w.reduce((a,x,i)=>a+x*(y[i]-mu)**2,0);const C=sw-w.reduce((a,x)=>a+x*x,0)/sw;const t2=Math.max(0,(Q-(k-1))/C);
 w=v.map(x=>1/(x+t2));sw=w.reduce((a,b)=>a+b);mu=w.reduce((a,x,i)=>a+x*y[i],0)/sw;const q=Math.max(1,w.reduce((a,x,i)=>a+x*(y[i]-mu)**2,0)/(k-1));const se=Math.sqrt(q/sw);return [mu-tq[k]*se,mu+tq[k]*se];}
const k=+process.argv[2],N=+process.argv[3],withSSA=process.argv[4]==='1';
const nl=100*2/(1+0.1)*1, ns=nl/10; // large = 10x small, mean ~100 : half large half small
const nsz=[];for(let i=0;i<k;i++)nsz.push(i%2===0?ns*1.0:nl); const mean=nsz.reduce((a,b)=>a+b)/k; const sc=100/mean; for(let i=0;i<k;i++)nsz[i]=Math.max(5,Math.round(nsz[i]*sc));
const r=rng(77+k);const cov={hksj:0,fid:0,m1:0,m2:0},wid={hksj:0,fid:0,m1:0,m2:0};let tot=0;
const I2=0.5;
for(let s=0;s<N;s++){
 const sig2=nsz.map(n=>chi(r,2*n-2)/(2*n-2)); const v=nsz.map((n,i)=>2*sig2[i]/n);
 const typ=v.reduce((a,b)=>a+b)/k; // arithmetic mean as paper
 const tau2=I2/(1-I2)*typ; const y=v.map(x=>Math.sqrt(tau2)*nrm(r)+Math.sqrt(x)*nrm(r)); // mu=0
 const h=hksj(y,v,k); const f=m.fiducialCI(y,v,{B:2000,seed:s+1});
 const add=(n,lo,hi)=>{cov[n]+=(lo<=0&&0<=hi)?1:0;wid[n]+=hi-lo;};
 add('hksj',h[0],h[1]);add('fid',f.lo,f.hi);
 if(withSSA){const q=m.ssaCI(y,v,{B:150,seed:s+5,iters:22});add('m1',q.mod1.lo,q.mod1.hi);add('m2',q.mod2.lo,q.mod2.hi);}
 tot++;}
for(const n of Object.keys(cov)){if(!withSSA&&(n==='m1'||n==='m2'))continue;console.log('k='+k,n,'coverage',(cov[n]/tot).toFixed(3),'mean width',(wid[n]/tot).toFixed(3));}
