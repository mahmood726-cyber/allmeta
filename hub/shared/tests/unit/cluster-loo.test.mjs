import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const M = require('../../../../shared/multilevel-reml.js');
const R = require('../../../../shared/rve.js');
let L; try { L = require('../../../../shared/cluster-loo.js'); } catch { L = {}; }
const input = JSON.parse(readFileSync(new URL('../fixtures/cluster-loo-input.json',import.meta.url)));
const ref = JSON.parse(readFileSync(new URL('../fixtures/cluster-loo-reference.json',import.meta.url)));
const array = x => Array.isArray(x) ? x : [x];
const near = (a,b,label,tol=1e-4) => assert.ok(Number.isFinite(a) && Math.abs(a-b)<=tol,`${label}: ${a} vs ${b}`);
for(const c of ref.cases) test(`every deletion agrees with R: ${c.name}`,()=>{
  const mean=input.rows.reduce((s,r)=>s+r.X[1],0)/input.rows.length;
  const rows=input.rows.map(r=>c.model==='REML' ? {cluster:r.cluster,y:r.yi,v:r.vi} :
    {...r,X:c.moderator ? [1,r.X[1]-(c.centred?mean:0)] : [1]});
  const before=JSON.stringify(rows);
  for(const expected of c.omissions){
    const got=c.model==='REML'?L.multilevel(rows,expected.left):L.rve(rows,expected.left,{model:c.model,rho:c.rho});
    assert.equal(got.error,undefined,`${expected.left}: ${got.error}`);
    assert.equal(got.rows,expected.removed);
    const f=got.fit, e=expected.fit;
    if(c.model==='REML') {
      for(const [a,b] of [['mu','estimate'],['se','se'],['ciLo','lower'],['ciHi','upper'],['sigma2Between','between'],['sigma2Within','within']]) near(f[a],e[b],`${expected.left} ${a}`);
    } else {
      got.summary.forEach((s,j)=>{
        for(const [a,b] of [['estimate','estimate'],['se','se'],['df','df'],['ci_lo','lower'],['ci_hi','upper']]) near(s[a],array(e[b])[j],`${expected.left} ${a}`);
      });
      near(f.tau2,e.tau2,'tau2'); if(c.model==='HIER') near(f.omega2,e.omega2,'omega2');
      assert.equal(f.m_clusters,7);
    }
  }
  assert.equal(JSON.stringify(rows),before,'refits must not mutate input');
});
test('multilevel refuses a deletion that loses a variance component, naming the study',()=>{
  const r=[{cluster:'A',y:0.2,v:0.1},{cluster:'A',y:0.4,v:0.1},{cluster:'B',y:0.1,v:0.1}];
  for(const left of ['A','B']) {const d=L.multilevel(r,left); assert.equal(d.fit,undefined); assert.match(d.error,/not estimable/i); assert.ok(d.error.includes(left));}
});
test('RVE refuses too few clusters, rank loss and CR2 leverage loss, without changing the model',()=>{
  for(const model of ['CORR','HIER']) {
    const rows=input.rows.filter(r=>['A','B','C'].includes(r.cluster));
    const d=L.rve(rows,'A',{model}); assert.equal(d.fit,undefined); assert.match(d.error,/A.*not estimable.*clusters/i);
    const rank=input.rows.map(r=>({...r,X:[1,r.cluster==='A'?1:0]}));
    const lost=L.rve(rank,'A',{model}); assert.equal(lost.fit,undefined); assert.match(lost.error,/A.*not estimable/i);
  }
  const leverage=input.rows.map(r=>({...r,X:[1,['A','B'].includes(r.cluster)?1:0]}));
  const d=L.rve(leverage,'A',{model:'CORR'}); assert.equal(d.fit,undefined); assert.match(d.error,/CR2|leverage/i);
});
test('unknown study is refused instead of returning the full-data fit',()=>{
  assert.match(L.multilevel(input.rows.map(r=>({cluster:r.cluster,y:r.yi,v:r.vi})),'absent').error,/absent/);
  assert.match(L.rve(input.rows,'absent').error,/absent/);
});
