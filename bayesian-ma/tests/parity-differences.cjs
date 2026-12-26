// Replay the same committed oracle fixture without R or scratch-directory dependencies.
const P=require('../parity-b1.js'), F=require('./fixtures/parity-oracle.json');
const maxima={};
function check(key,a,b) {
  if(!Number.isFinite(b)) {if(a!==b) throw new Error(key+' endpoint mismatch');return;}
  const d=Math.abs(a-b)/Math.max(Math.abs(b),1e-300);
  maxima[key]=Math.max(maxima[key]||0,d);
  if(!(d<=1e-6)) throw new Error(key+': '+d);
}
for(const c of F.cases) {
 const rows=c.y.map((est,i)=>({label:'row '+(i+1),est,se:c.se[i]}));
 const p=P.posterior(rows,{tau:c.tau,flat:c.flat,mu0:c.mu0,priorSD:c.priorSD});
 check('exact-flat',p.mean,c.mean); check('conditional-sd',p.sd,c.sd);
 c.levels.forEach((l,i)=>P.interval(p,l).forEach((v,j)=>check('conditional-level',v,c.intervals[i][j])));
 c.probabilities.forEach((v,i)=>check('conditional-quantile',P.quantile(p,v),c.quantiles[i]==='Inf'?Infinity:c.quantiles[i]==='-Inf'?-Infinity:Number(c.quantiles[i])));
 P.exponentiated(p,.95).forEach((v,i)=>check('exponentiated-effect',v,c.exponentiated[i]));
 P.studyForest(rows).forEach((r,i)=>[r.mean,r.lower,r.upper].forEach((v,j)=>check('study-forest',v,c.forest[i][j])));
 check('unit-information-sd',P.uisd(c.n,c.se),c.uisd);
 P.individualUISD(c.n,c.se).forEach((v,i)=>check('individual-information-sd',v,c.individual[i]));
}
console.log(JSON.stringify(maxima,null,2));
