// POTH next to P-scores on the 12 corpus networks (random effects, DL tau). Run: node poth-corpus.cjs > poth-corpus.json
const N=require('../../../shared/nma-multiarm-v1.js'),P=require('../../../shared/poth-subsets.js'),corpus=require('../../../nma/validate/corpus/reference.json');
const rank=a=>{const o=a.map((v,i)=>[v,i]).sort((x,y)=>x[0]-y[0]),r=[];let i=0;while(i<o.length){let j=i;while(j+1<o.length&&o[j+1][0]===o[i][0])j++;for(let k=i;k<=j;k++)r[o[k][1]]=(i+j)/2+1;i=j+1;}return r;};
const spearman=(x,y)=>{const a=rank(x),b=rank(y),n=a.length,ma=a.reduce((s,v)=>s+v)/n,mb=b.reduce((s,v)=>s+v)/n;let sab=0,sa=0,sb=0;for(let i=0;i<n;i++){sab+=(a[i]-ma)*(b[i]-mb);sa+=(a[i]-ma)**2;sb+=(b[i]-mb)**2;}return sab/Math.sqrt(sa*sb);};
const out=[];
for(const d of corpus.datasets){
  const rows=d.contrasts.map(x=>({study:x.studlab,t1:x.treat2,t2:x.treat1,est:x.TE,se:x.seTE}));const a=N.analyse(rows,{});if(!a.ok)continue;
  const L=a.random,n=a.treatments.length;let sig=0,pairs=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){pairs++;if(L.pval[i][j]<0.05)sig++;}
  const W=P.pairProbs(L,true),sc=P.scores(W),poth=P.poth(sc),order=sc.map((s,i)=>i).sort((x,y)=>sc[y]-sc[x]);
  const topP=L.pval[order[0]][order[1]];
  const loo=P.leaveOneOut(W),cum=P.cumulative(W);
  out.push({network:d.dataset,treatments:n,poth:+poth.toFixed(4),significantPairs:sig,pairs,shareSignificant:+(sig/pairs).toFixed(3),
    best:a.treatments[order[0]],second:a.treatments[order[1]],bestVsSecondP:+topP.toFixed(4),bestDistinguishableFromSecond:topP<0.05,
    mostCertainAtK:cum.reduce((b,c)=>c.cpoth>b.cpoth?c:b).k,biggestResidualTreatment:a.treatments[loo?loo.reduce((b,c)=>Math.abs(c.residual)>Math.abs(b.residual)?c:b).index:0]});
}
const summary={networks:out.length,pothBelow05:out.filter(o=>o.poth<0.5).map(o=>o.network),
  bestNotDistinguishableFromSecond:out.filter(o=>!o.bestDistinguishableFromSecond).map(o=>o.network),
  pothBelow05AndStillARankedBest:out.filter(o=>o.poth<0.5).length,
  spearmanPothVsShareSignificant:+spearman(out.map(o=>o.poth),out.map(o=>o.shareSignificant)).toFixed(3),
  medianPoth:+out.map(o=>o.poth).sort((a,b)=>a-b)[Math.floor(out.length/2)].toFixed(3)};
console.log(JSON.stringify({setting:'random effects, DerSimonian-Laird tau, smaller estimates better (POTH is the same in either direction); contrasts from nma/validate/corpus/reference.json',summary,networks:out},null,1));
