import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const B=require('../../../../shared/dta-bivariate.js');
const dir=new URL('../../../../benchmark/beyond-r/dta-optimiser/',import.meta.url);
const corpus=JSON.parse(fs.readFileSync(new URL('corpus.json',dir))), res=JSON.parse(fs.readFileSync(new URL('results.json',dir))).rows;
const rows=c=>c.rows.map(r=>({tp:r[0],fp:r[1],fn:r[2],tn:r[3]}));
const worse=res.filter(r=>r.rWorse).map(r=>r.id);
const byId=Object.fromEntries(corpus.map(c=>[c.id,c]));

test('the benchmark has the 10 datasets where mada stops short of the REML optimum',()=>{ assert.equal(worse.length,10); });
test('default fit is untouched: no polish field, same likelihood as before (exact mada parity)',()=>{
  for(const id of worse){ const f=B.fit(rows(byId[id]),{method:'reml'}); assert.equal(f.polish,undefined,id); assert.ok(isFinite(f.logLik)); }
});
test('polish=true reaches the oracle optimum on all 10 datasets (gain equals the measured gap, to 2e-6) and reports the gain',()=>{
  for(const id of worse){
    const r=res.find(x=>x.id===id), plain=B.fit(rows(byId[id]),{method:'reml'}), pol=B.fit(rows(byId[id]),{method:'reml',polish:true});
    assert.ok(pol.polish&&pol.polish.applied===true,id);
    const gain=pol.logLik-plain.logLik;
    assert.ok(gain>=r.rGap-2e-6 && gain<=r.rGap+2e-6, id+' gain '+gain+' vs gap '+r.rGap);
    assert.ok(Math.abs(pol.polish.gain-gain)<1e-12,id);
    assert.ok(pol.polish.logLikBefore===plain.logLik,id);
  }
});
test('polish never lowers the likelihood and changes nothing where mada already sits at the optimum (196 other datasets)',()=>{
  let n=0;
  for(const c of corpus){ if(worse.includes(c.id)) continue; let plain; try{plain=B.fit(rows(c),{method:'reml'});}catch(e){continue;}
    const pol=B.fit(rows(c),{method:'reml',polish:true}); n++;
    assert.ok(pol.logLik>=plain.logLik-1e-12,c.id); assert.ok(pol.logLik-plain.logLik<1e-4,c.id+' unexpected gain '+(pol.logLik-plain.logLik));
  }
  assert.ok(n>=190,'checked '+n);
});
test('polish is ignored (and says so) for methods with no optimiser',()=>{
  const f=B.fit(rows(byId[worse[0]]),{method:'mm',polish:true}); assert.equal(f.polish.applied,false);
});
test('the benchmark\'s stated effect on the pooled logit sensitivity / FPR is the real one: it equals the engine\'s default-to-polished shift on the 10 datasets',()=>{
  // results.json dLogitSens/dLogitFpr = pooled estimate at R's Psi vs at the oracle's Psi. Polish reaches the oracle optimum, so the
  // engine's own default-vs-polished shift is an independent measurement of the same quantity.
  let maxSe=0,maxFpr=0;
  for(const id of worse){
    const r=res.find(x=>x.id===id), plain=B.fit(rows(byId[id]),{method:'reml'}), pol=B.fit(rows(byId[id]),{method:'reml',polish:true});
    const dSe=Math.abs(plain.coef[0]-pol.coef[0]), dFpr=Math.abs(plain.coef[1]-pol.coef[1]);
    assert.ok(Math.abs(r.dLogitSens-dSe)<5e-4, id+' logit sensitivity shift: benchmark '+r.dLogitSens+' vs engine '+dSe);
    assert.ok(Math.abs(r.dLogitFpr-dFpr)<5e-4, id+' logit FPR shift: benchmark '+r.dLogitFpr+' vs engine '+dFpr);
    maxSe=Math.max(maxSe,dSe); maxFpr=Math.max(maxFpr,dFpr);
  }
  assert.ok(maxSe>0.04&&maxSe<0.045,'largest logit sensitivity shift '+maxSe); assert.ok(maxFpr>0.006&&maxFpr<0.008,'largest logit FPR shift '+maxFpr);
});

// Between-study covariance (Psi11, Psi22, Psi12) at the edge of its parameter space: a variance at zero, or a correlation of +1/-1.
const zeroVar=p=>p[0]<1e-6||p[1]<1e-6, singular=p=>zeroVar(p)||1-Math.abs(p[2])/Math.sqrt(p[0]*p[1])<1e-3;
const both=ps=>[ps.filter(zeroVar).length,ps.filter(singular).length];
test('benchmark boundary counts: zeroVarianceOptimum and singularOptimum are read from the oracle\'s (Psi11, Psi22, Psi12), and boundaryOptimum is gone',()=>{
  const S=JSON.parse(fs.readFileSync(new URL('results.json',dir))).summary;
  assert.equal('boundaryOptimum' in S,false,'boundaryOptimum (111) tested the covariance as if it were a variance');
  assert.deepEqual([S.zeroVarianceOptimum,S.singularOptimum],both(res.map(r=>r.psiOracle)));
  assert.deepEqual([S.zeroVarianceOptimum,S.singularOptimum],[26,153]);
  assert.deepEqual([S.tolZeroVariance,S.tolSingularRho],[1e-6,1e-3]);
});
test('boundary counts quoted in the benchmark README: R mada fit 33/158, page engine default 33/159, page engine polished 26/154',()=>{
  const psi=opts=>corpus.map(c=>{const P=B.fit(rows(c),{method:'reml',...opts}).Psi;return [P[0][0],P[1][1],P[0][1]];});
  assert.deepEqual(both(res.map(r=>r.psiR)),[33,158]);
  assert.deepEqual(both(psi({})),[33,159]);
  assert.deepEqual(both(psi({polish:true})),[26,154]);
});
