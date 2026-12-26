import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const P=require('../../../../shared/poth-subsets.js'), H=require('../../../../shared/poth.js'), N=require('../../../../shared/nma-multiarm-v1.js');
const corpus=require('../../../../nma/validate/corpus/reference.json');
const close=(a,b,t,w)=>assert.ok(Math.abs(a-b)<=t,w+': '+a+' vs '+b);
// W[i][j] = P(i better than j)
const perfect=n=>Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?null:i<j?1:0)); // treatment 0 beats everyone ...
const flat=n=>Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?null:0.5));

test('maximum certainty gives POTH 1 (any n), no information gives 0; P-scores average 0.5',()=>{
  for(const n of [2,3,5,8]){ close(P.pothOf(perfect(n)),1,1e-12,'perfect '+n); close(P.pothOf(flat(n)),0,1e-12,'flat '+n); close(P.scores(perfect(n)).reduce((a,b)=>a+b)/n,0.5,1e-12,'mean'); }
});
test('subset forms: cumulative at k = n equals POTH; perfect hierarchy has every leave-one-out residual 0 (paper, section 2.5.1); residuals within [-1, 1]',()=>{
  const W=perfect(6), loo=P.leaveOneOut(W); loo.forEach(x=>close(x.residual,0,1e-12,'residual'));
  const cum=P.cumulative(W); assert.equal(cum.length,5); close(cum[cum.length-1].cpoth,P.pothOf(W),1e-12,'cPOTH_n');
  const mix=[[null,.9,.8,.55],[.1,null,.6,.5],[.2,.4,null,.45],[.45,.5,.55,null]]; mix.forEach((r,i)=>r.forEach((v,j)=>{if(i<j&&v!==null)mix[j][i]=1-v;}));
  P.leaveOneOut(mix).forEach(x=>assert.ok(x.residual>=-1&&x.residual<=1));
  close(P.cumulative(mix).at(-1).cpoth,P.pothOf(mix),1e-12,'mix cPOTH_n');
});
test('a treatment that is alone at the top raises POTH, treatments that overlap lower it (paper section 2.5.3: residual sign)',()=>{
  // A clearly best, B C D indistinguishable
  const W=[[null,.99,.99,.99],[.01,null,.5,.5],[.01,.5,null,.5],[.01,.5,.5,null]];
  const loo=P.leaveOneOut(W); assert.ok(loo[0].residual>0,'A (clear winner) raises certainty'); [1,2,3].forEach(j=>assert.ok(loo[j].residual<0,'overlapping treatment '+j+' lowers it'));
  const cum=P.cumulative(W); assert.equal(cum[0].k,2); assert.ok(cum[0].cpoth>cum[2].cpoth,'cPOTH is highest for the top two, then falls as overlapping treatments join');
});
test('two treatments: POTH = 4 (P - 0.5)^2; fewer than 2 or 3 treatments are refused where the formula needs more',()=>{
  const W=[[null,.8],[.2,null]]; close(P.pothOf(W),4*0.09,1e-12,'m=2'); assert.equal(P.leaveOneOut(W),null); assert.equal(P.scores([[null]]),null);
});
// Real networks: the P-scores built here are the page engine's (netrank) to rounding, in both directions and both models, and POTH equals shared/poth.js
test('on 12 real networks (netmeta data sets, corpus) P-scores equal the NMA engine and POTH equals shared/poth.js',()=>{
  let nets=0;
  for(const d of corpus.datasets){
    const rows=d.contrasts.map(x=>({study:x.studlab,t1:x.treat2,t2:x.treat1,est:x.TE,se:x.seTE}));
    const a=N.analyse(rows,{}); if(!a.ok) continue; nets++;
    for(const model of ['common','random']) for(const small of [true,false]){
      const b=N.analyse(rows,{smallValues:small?'desirable':'undesirable'}), W=P.pairProbs(b[model],small), sc=P.scores(W), ref=b.pscore[model];
      sc.forEach((s,i)=>close(s,ref[i],1e-12,d.dataset+' '+model+' P-score'));
      close(P.poth(sc),H.poth(ref).poth,1e-12,d.dataset+' POTH');
    }
  }
  assert.equal(nets,12);
});
// Anchors from the existing R-checked page (hub/shared/tests/poth-e2e.spec.mjs): netrank on netmeta's own data
test('POTH of netmeta smokingcessation (random effects) is 0.669210015691945 and Senn2013 0.668558660353419 (R poth package, as pinned for the POTH page)',()=>{
  for(const [id,want] of [['smokingcessation',0.669210015691945],['Senn2013',0.668558660353419]]){
    const d=corpus.datasets.find(x=>x.dataset===id), rows=d.contrasts.map(x=>({study:x.studlab,t1:x.treat2,t2:x.treat1,est:x.TE,se:x.seTE}));
    const b=N.analyse(rows,{smallValues:'desirable'}); close(P.poth(P.scores(P.pairProbs(b.random,true))),want,5e-4,id); // corpus contrasts are rounded differently from the raw data sets: 4 digits
  }
});
// R reference (WebR, netmeta 3.4-0): POTH, leave-one-out residuals and cumulative POTH from Wigle et al. Eq 5, 10-12 written in R,
// P-scores checked against netrank() (largest difference 1.1e-16). The CRAN poth package is not in the WebR bundle; the full-set
// value is separately pinned against it for the POTH page (shared/poth.js header).
import fs from 'node:fs';
test('JS equals the R reference on 12 networks x common/random x both directions: POTH, 3 to n leave-one-out residuals, cumulative POTH (1e-12)',()=>{
  const R=JSON.parse(fs.readFileSync(new URL('../../../../benchmark/beyond-r/netimpact-poth/poth-reference.json',import.meta.url),'utf8')).networks;
  let checks=0;
  for(const d of corpus.datasets){
    if(!R[d.dataset]) continue;
    const rows=d.contrasts.map(x=>({study:x.studlab,t1:x.treat2,t2:x.treat1,est:x.TE,se:x.seTE}));
    for(const model of ['common','random']) for(const dir of ['small','large']){
      const r=R[d.dataset][model][dir], b=N.analyse(rows,{smallValues:dir==='small'?'desirable':'undesirable'}), W=P.pairProbs(b[model],dir==='small');
      const to=r.trts.map(t=>b.treatments.indexOf(t)); assert.ok(to.every(i=>i>=0),d.dataset);
      // reorder JS matrix to R's treatment order
      const Wr=to.map(i=>to.map(j=>W[i][j]));
      const tag=d.dataset+' '+model+' '+dir;
      close(P.pothOf(Wr),r.poth,1e-12,tag+' POTH'); checks++;
      if(r.loo){ P.leaveOneOut(Wr).forEach((x,j)=>close(x.residual,r.loo[j],1e-12,tag+' rPOTH '+j)); checks+=r.loo.length; }
      P.cumulative(Wr).forEach((x,i)=>close(x.cpoth,r.cum[i],1e-12,tag+' cPOTH k='+x.k)); checks+=r.cum.length;
    }
  }
  assert.equal(checks,704);
});
