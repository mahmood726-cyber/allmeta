const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../../shared/nma-multiarm-v1.js');
const S=require('../../shared/nma-survival-nph.js');
global.AlmNmaSurvivalNPH=S;
const P=require('../page-local.js');
const r=(study,treatment,interval,events,ptime)=>({study,treatment,interval,events,ptime});
const rows=[r('s1','A','1',40,1000),r('s1','B','1',30,1000),r('s2','A','1',0,900),r('s2','C','1',20,900),r('s3','B','1',28,850),r('s3','C','1',22,800)];
test('summary says where the correction went and what the other choice would give',()=>{
 const all=P.correctionSummary(rows,{cc:0.5,ccTo:'all'},S);
 assert.equal(all.total,3);assert.equal(all.corrected,3);assert.equal(all.zero,1);
 assert.match(all.text,/added to every arm of all 3 study-intervals/);
 assert.match(all.text,/only where an interval has a zero count \(R meta default\)/);
 assert.ok(all.maxDiff>0);
 const o=P.correctionSummary(rows,{cc:0.5,ccTo:'only0'},S);
 assert.equal(o.corrected,1);assert.match(o.text,/only in the 1 of 3 study-intervals with a zero count/);
 assert.ok(Math.abs(o.maxDiff-all.maxDiff)<1e-12);
});
test('no zero counts: only0 says nothing was added; zero correction says none',()=>{
 const nz=rows.map(x=>x.events===0?r(x.study,x.treatment,x.interval,5,x.ptime):x);
 const o=P.correctionSummary(nz,{cc:0.5,ccTo:'only0'},S);
 assert.equal(o.corrected,0);assert.match(o.text,/no arm had a zero count, so nothing was added/);
 const a=P.correctionSummary(nz,{cc:0.5,ccTo:'all'},S);
 assert.match(a.text,/no arm had a zero count/);
 const z=P.correctionSummary(nz,{cc:0,ccTo:'all'},S);
 assert.match(z.text,/No continuity correction/);assert.equal(z.maxDiff,0);
});
