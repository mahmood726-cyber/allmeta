const P=require('../parity-b2.js'),F=require('./fixtures/parity-b2-oracle.json');
const maxima={sensitivity:0,i2:0,dl:0,he:0,hs:0,hsk:0,sj:0,eb:0,pooled:0};
function add(key,a,b){maxima[key]=Math.max(maxima[key],Math.abs(a-b)/Math.max(1,Math.abs(b)));}
for(const c of F.cases){
 const r=c.y.map((est,i)=>({est,se:c.se[i]}));
 P.curve(r,c.grid,{flat:false,mu0:.4,priorSD:1.3}).forEach((p,i)=>{add('sensitivity',p.mean,c.curve[i][0]);add('sensitivity',p.sd,c.curve[i][1]);});
 c.grid.forEach((t,i)=>add('i2',P.I2(r,t),c.I2[i]));
 for(const m of ['DL','HE','HS','HSk','SJ','EB']){add(m.toLowerCase(),P[m](r),c.fits[m].tau2);const p=P.pooled(r,m);for(const key of ['tau2','mean','se','lower','upper','z'])add('pooled',p[key],c.fits[m][key]);}
}
for(const [key,v] of Object.entries(F.validation))if(v.accepted){const [m,s]=key.split(':'),r=[.2,-.3,.7].map((est,i)=>({est,se:Number(s.split(',')[i])}));add(m.toLowerCase(),P[m](r),v.tau2);}
console.log(JSON.stringify(maxima,null,2));
