const W='../../';
const UO=require(W+'shared/umbrella-overlap-v1.js'), OP=require(W+'shared/overlap-pooling.js');
console.log(Object.keys(UO));
const R=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));
const rows=[];
for(const c of R){
  if(c.c<2){rows.push({name:c.name,note:'c<2 skipped',N:c.N,r:c.r,c:c.c});continue;}
  const input={reviews:c.reviews}; if(c.effects) input.effects=c.effects;
  const a=c.effects?OP.analyse(input):(()=>{const ov=UO.overlap(c.reviews);return ov.ok?{ok:true,overlap:ov}:ov})(); if(!a.ok){rows.push({name:c.name,fail:a.error||a.error,cR:c.c,cca_R:c.cca});continue;}
  const o=a.overlap||a; 
  const row={name:c.name,c:c.c,r:c.r,N:c.N,cca_R:c.cca,cca_page:o.cca,dCCA:Math.abs(o.cca-c.cca)};
  // pairwise shared compare
  if(o.matrix||o.shared){ }
  if(c.effects&&c.naive){row.dNaiveMu=Math.abs(a.naive.mu-c.naive[0]);row.dNaiveSE=Math.abs(a.naive.se-c.naive[1]);
    row.dUniqMu=Math.abs(a.unique.mu-c.unique[0]);row.dUniqSE=Math.abs(a.unique.se-c.unique[1]);
    row.dGlsMu=Math.abs(a.glsExact.mu-c.gls[0]);row.dGlsSE=Math.abs(a.glsExact.se-c.gls[1]);
    row.naive=[a.naive.mu,a.naive.se];row.unique=[a.unique.mu,a.unique.se];row.gls=[a.glsExact.mu,a.glsExact.se];
    row.fpf=a.fpf;
    // approx
    const b=OP.analyse({reviews:c.reviews,estimates:c.revEst.est.map((e,i)=>({est:e,se:c.revEst.se[i]}))}); row.glsApprox=[b.glsApprox.mu,b.glsApprox.se];}
  rows.push(row);
}
require('fs').writeFileSync(process.argv[2]+'.cmp.json',JSON.stringify(rows,null,1));
for(const r of rows) console.log(JSON.stringify(r));

