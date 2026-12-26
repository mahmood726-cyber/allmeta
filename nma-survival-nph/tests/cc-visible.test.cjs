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
 assert.match(all.text,/only where an interval has a zero count/);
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
test('the stated difference is that of the model, tau2 estimator and reference on show',()=>{
 const z=[r('s1','A','1',12,1000),r('s1','B','1',3,1000),r('s2','A','1',8,900),r('s2','C','1',0,900),r('s3','B','1',6,850),r('s3','C','1',1,800),
  r('s4','A','1',20,1500),r('s4','B','1',22,1400),r('s5','A','1',9,700),r('s5','C','1',7,650),r('s6','A','1',4,500),r('s6','B','1',0,500)];
 // log-HRs B and C vs A from meta::pairwise(sm = "IRR", method.incr = "only0" or "all") and netmeta(random, method.tau = m)
 const R={DL:[[-0.551374,-1.325994],[-0.519324,-1.207034]],REML:[[-0.566836,-1.354940],[-0.537911,-1.237013]]};
 for(const m of ['DL','REML'])for(const ccTo of ['all','only0']){
  const want=Math.max(...[0,1].map(i=>Math.abs(R[m][0][i]-R[m][1][i])));
  assert.ok(Math.abs(P.correctionSummary(z,{cc:0.5,ccTo,model:'re',method:m},S).maxDiff-want)<3e-6,m+' '+ccTo);
 }
 const o={cc:0.5,model:'fe',ref:'B'},a=S.fit(z,o),b=S.fit(z,{...o,ccTo:'all'});
 assert.equal(P.correctionSummary(z,o,S).maxDiff,Math.max(...['A','C'].map(t=>Math.abs(a.pooled[t].logHR-b.pooled[t].logHR))));
});
test('nothing pooled: no statement about how far a pooled log-HR would move',()=>{
 assert.doesNotMatch(P.correctionSummary([r('s1','A','1',5,10),r('s2','B','1',3,10)],{cc:0.5},S).text,/would move/);
});
test('default is R\'s rule: no ccTo means only where a zero count; "all" is the option',()=>{
 const rr=[r('s1','A','1',40,1000),r('s1','B','1',30,1000)];
 const d=S.fit(rr,{cc:0.5}),o=S.fit(rr,{cc:0.5,ccTo:'only0'}),a=S.fit(rr,{cc:0.5,ccTo:'all'});
 assert.deepEqual(d.pooled,o.pooled);assert.notDeepEqual(d.pooled,a.pooled);
 assert.match(P.correctionSummary(rr,{cc:0.5},S).text,/no arm had a zero count, so nothing was added/);
});
test('the page starts on R\'s rule, and the downloaded analysis always names the rule used',()=>{
 const html=require('node:fs').readFileSync('nma-survival-nph/index.html','utf8');
 assert.match(html,/<option value="only0" selected>/);assert.doesNotMatch(html,/<option value="all" selected>/);
 const p=require('./page-harness.cjs').page();
 for(const to of ['only0','all']){
  p.nodes['cc-to'].value=to;p.nodes.run.click();
  assert.equal(JSON.parse(P.snapshot('',p.ctx.window.__almNphLast)).analysis.opts.ccTo,to);
 }
});
