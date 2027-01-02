import test from 'node:test';
import assert from 'node:assert/strict';
import {grade,forest,metareg,pubbias,median,require,loaded,functions,read} from './fxh01-boundary-engines.mjs';
import {loadEngine} from './p05-heterogeneity-engine.mjs';
import {page as converter,esPlus} from './_rbug-es-conv-page.mjs';

for (const [p,m] of [['analyse-my-data','analyse-my-data'],['rare-events-glmm','rare-events-glmm'],['rve-meta','rve'],['grade-sof','egger']]) loaded(p,`../shared/${m}.js`);
loaded('median-to-mean','fivenum-batch.js');
loaded('effect-size-converter','es-plus.js');
const A=require('../../../../shared/analyse-my-data.js');
const Core=require('../../../../shared/ma-core.js');
require('../../../../shared/stats-qt.js');
const R=require('../../../../shared/rve.js'), E=require('../../../../shared/rve-extras.js');
const Rare=require('../../../../shared/rare-events-glmm.js'), Egger=require('../../../../shared/egger.js');
const Batch=require('../../../../median-to-mean/fivenum-batch.js');
const F=forest(), M=metareg(), P=pubbias(), G=grade(), H=loadEngine(), Med=median(), C=converter(), ES=esPlus();
const RarePage=functions('rare-events-glmm','function parse(text)', 'function fmt(', ['parse']);
const y=[0.2,-0.1,0.5], se=[0.1,0.2,0.3];
const csv=(ys=y,ses=se,labels=ys.map((_,i)=>`S${i}`))=>ys.map((v,i)=>`${labels[i]},${v},${ses[i]}`).join('\n');
const aRead=text=>{const t=A.parseTable(text), d=A.detect(t);return {t,d,checks:A.validate(t,d),fx:A.toEffects(t,d,{measure:'OR'})};};
const aFit=text=>A.analyse(aRead('study,yi,sei\n'+text).fx);
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6*Math.max(Math.abs(a),Math.abs(b),1e-300),`${a} != ${b}`);
const finite=(o,keys)=>keys.forEach(k=>assert.ok(Number.isFinite(o[k]),`${k}: ${o[k]}`));
const rRows=(ys=y,vs=se.map(s=>s*s),ids=ys.map((_,i)=>`S${i}`))=>ys.map((yi,i)=>({yi,vi:vs[i],cluster:ids[i],X:[1]}));
const rareRows=k=>Array.from({length:k},(_,i)=>({label:`S${i}`,events_T:i+2,n_T:100,events_C:i+4,n_C:100}));
const mCSV=rows=>'study,n,min,q1,median,q3,max\n'+rows.join('\n');
const mBatch=rows=>{const p=Batch.parseStudies(mCSV(rows));assert.ok(!p.error,p.error);assert.equal(p.rowErrors.length,0);return Batch.analyse(p.studies,{test:false}).rows;};
const mManual=values=>{for(const [k,v] of Object.entries({scenario:'C1',n:20,a:1,q1:2,m:3,q3:4,b:5,...values}))Med.el(k).value=String(v);Med.fire('btn-run');return Med.ctx.__almLastM2M();};

for(const k of [0,1,2,3]) {
 const ys=y.slice(0,k),ses=se.slice(0,k),input=csv(ys,ses);
 test(`analyse-my-data k=${k}`,()=>{if(k<2)assert.throws(()=>aFit(input),/at least 2/);else finite(aFit(input),['mu','se','tau2']);});
 test(`forest-plot k=${k}`,()=>{const rows=F.parseStudies(input).studies;const fit=F.poolRE_PM(rows);if(k<2)assert.equal(fit,null);else finite(fit,['mu','se','tau2','lo','hi','piLo','piHi']);if(k)finite(F.poolFE(rows),['mu','se']);});
 test(`heterogeneity k=${k}`,()=>{const r=H({yi:ys,se:ses},'pm');assert.equal(r.k,k);if(k<2)assert.equal(r.notPooled,true);else{finite(r.sum,['mu','se','Q']);assert.equal(r.pi.df,k-1);}});
 test(`meta-regression k=${k}`,()=>{const rows=M.parseStudies(ys.map((v,i)=>`S${i},${v},${ses[i]},${i}`).join('\n')).studies;const f=M.fitPM(rows);if(k<3)assert.equal(f,null);else finite(f.fit,['b0','b1','rss']);});
 test(`rve-meta k=${k}`,()=>{const rows=rRows(ys,ses.map(s=>s*s));if(k<2)assert.throws(()=>R.fitCORR(rows),/no rows|insufficient clusters/);else{const f=R.fitCORR(rows);finite({beta:f.beta[0],se:f.se_robust[0],df:f.df[0]},['beta','se','df']);}});
 test(`rare-events-glmm k=${k}`,()=>{const r=Rare.fitCMAL(rareRows(k));assert.equal(r.ok,k>=2);if(r.ok)finite(r,['theta','se_theta','tau2']);else assert.match(r.error,/at least 2/);});
 test(`grade-sof integrity Egger k=${k}`,()=>{const r=Egger.eggerTest(ys.map((v,i)=>({y:v,se:ses[i]})));if(k<3)assert.equal(r,null);else finite(r,['intercept','se','p']);});
 test(`pubbias-tests k=${k}: parser preserves rows; page requires five`,()=>{const rows=P.parseTESE(ys.map((v,i)=>`${v},${ses[i]}`).join('\n'));assert.equal(rows.length,k);assert.match(read('pubbias-tests/index.html'),/if \(rows.length < 5\)/);if(k===3)finite(P.eggerGeneric(rows),['b0','seB0','p']);});
 test(`median-to-mean batch k=${k}`,()=>{const rows=mBatch(Array.from({length:k},(_,i)=>`S${i},20,1,2,3,4,5`));assert.equal(rows.length,k);rows.forEach(r=>finite(r,['mean','sd']));});
}

for(const v of [0,-1,'bad']) {
 test(`invalid variance/text ${v}: analyse, forest, heterogeneity, meta-regression, RVE`,()=>{
  const bad=`Bad,0.2,${v}`, good=csv();
  const a=aRead('study,yi,sei\n'+bad+'\n'+good);assert.ok(a.checks.some(x=>x.severity==='error'));assert.equal(a.fx.dropped.length,1);
  const fp=F.parseStudies(bad+'\n'+good);assert.equal(fp.studies.length,0);assert.ok(fp.warnings.some(w=>/Line 1/.test(w)));
  const hp=functions('heterogeneity','function parseStudies(', 'function weightedSums(', ['parseStudies']);
  const h=hp.parseStudies(bad+'\n'+good);assert.equal(h.studies.length,0);assert.ok(h.warnings.some(w=>/Line 1/.test(w)));
  assert.equal(M.parseStudies(bad+',1\nS,0.1,0.2,0').warnings.length,1);
  assert.throws(()=>E.parseStudies(`cluster,yi,vi\nBad,0.2,${v}`));
  assert.throws(()=>R.fitCORR(rRows().map((r,i)=>i? r:{...r,vi:v})));
 });
 test(`pubbias-tests refuses SE ${v}`,()=>assert.throws(()=>P.parseTESE(`0.2,${v}`)));
 test(`effect-size-converter SE ${v} is refused or explicitly point-only`,()=>{
  const rows=C.convert({'in-type':'OR','in-est':'0.8','in-se':String(v)});
  if(v===0)assert.ok(rows.length===0||rows.every(r=>r.lo===undefined));
  else assert.ok(rows.length===0||rows.every(r=>r.lo===undefined));
 });
}

for(const scale of [1e-12,1,1e12]) {
 const ys=y.map(v=>v*scale),ses=se.map(v=>v*scale),text=csv(ys,ses);
 test(`effect scale ${scale}: analyse, forest, heterogeneity, meta-regression, RVE`,()=>{
  near(aFit(text).mu/scale,aFit(csv()).mu);
  const f=F.poolRE_PM(F.parseStudies(text).studies),f0=F.poolRE_PM(F.parseStudies(csv()).studies);near(f.mu/scale,f0.mu);near(f.se/scale,f0.se);
  near(H({yi:ys,se:ses},'pm').sum.mu/scale,H({yi:y,se},'pm').sum.mu);
  const fit=M.fitPM(M.parseStudies(ys.map((v,i)=>`S${i},${v},${ses[i]},${i}`).join('\n')).studies);
  const base=M.fitPM(M.parseStudies(y.map((v,i)=>`S${i},${v},${se[i]},${i}`).join('\n')).studies);
  near(fit.fit.b1/scale,base.fit.b1);
  near(R.fitCORR(rRows(ys,ses.map(s=>s*s))).beta[0]/scale,R.fitCORR(rRows()).beta[0]);
 });
 test(`equal variances ${scale}: HKSJ floor and PI t(k-1)`,()=>{
  const ys=[0.2,0.2,0.2],ses=ys.map(()=>Math.sqrt(scale)),f=F.poolRE_PM(F.parseStudies(csv(ys,ses)).studies);
  assert.equal(f.qFloored,1);near(f.se,f.seBase);near(f.tCrit,Core._qt(0.975,2));
  near(f.piHi-f.mu,f.tCrit*Math.sqrt(f.tau2+f.se*f.se));
  assert.equal(Egger.eggerTest(ys.map(v=>({y:v,se:ses[0]}))),null);
  assert.throws(()=>P.eggerGeneric(ys.map(te=>({te,se:ses[0]}))),/singular|equal|precision/i);
 });
 test(`median summaries scale ${scale}, ties and sample size 1e12`,()=>{
  const r=mManual({a:scale,q1:2*scale,m:3*scale,q3:4*scale,b:5*scale});assert.ok(!r.refused);near(r.estimates[0].mean/scale,3);
  const tied=mManual({a:scale,q1:scale,m:scale,q3:scale,b:scale});assert.ok(!tied.refused);assert.equal(tied.estimates[0].sd,0);
  assert.ok(!mManual({n:1e12}).refused);
 });
 test(`converter positive ratio ${scale} keeps log scale`,()=>{
  const rows=C.convert({'in-type':'OR','in-est':String(scale),'in-se':'0.1'});const r=rows.find(r=>r.scale==='ln(OR)');assert.equal(r.point,Math.log(scale));assert.equal(r.se,0.1);
 });
}

for(const bad of [-1,'bad',1e-12])test(`negative/text/fractional counts ${bad}`,()=>{
 const input=`A,${bad},100,4,100\nB,2,100,4,100`;
 const a=aRead('study,events1,n1,events0,n0\n'+input);
 if(bad===1e-12)assert.ok(a.checks.some(c=>c.code==='FRACTIONAL_COUNT'));
 else { assert.ok(a.checks.some(c=>c.severity==='error'));assert.equal(a.fx.dropped.length,1); }
 assert.ok(RarePage.parse(input).errors.length);
 assert.throws(()=>P.parseBinary(`${bad},100,4,100`));
 // escalc permits non-integer cell weights; do not impose GLMM's count contract here.
 if(bad===1e-12)finite(ES.compute('OR',{ai:bad,bi:100,ci:4,di:100}),['yi','vi']);
 else assert.throws(()=>ES.compute('OR',{ai:bad,bi:100,ci:4,di:100}));
});

for(const all of [true,false])test(`zero events ${all?'both arms':'one arm'}: analyse, rare-events, pubbias, converter`,()=>{
 const rows=rareRows(3).map(r=>({...r,events_T:0,events_C:all?0:r.events_C}));
 const a=aRead('study,events1,n1,events0,n0\n'+rows.map(r=>`${r.label},${r.events_T},${r.n_T},${r.events_C},${r.n_C}`).join('\n'));
 if(all)assert.throws(()=>A.analyse(a.fx),/no events/);else finite(A.analyse(a.fx),['mu','se']);
 const fit=Rare.fitCMAL(rows);assert.equal(fit.ok,false);assert.match(fit.error,all?/at least 2/:/separat|infinite/i);
 const p=P.analysisSet(true,rows.map(r=>`${r.events_T},${r.n_T},${r.events_C},${r.n_C}`).join('\n'));assert.equal(p.rows.length,all?0:3);
 const es=ES.compute('OR',{ai:0,bi:100,ci:all?0:4,di:all?100:96});finite(es,['yi','vi']);
});

test('zero-cell correction only on zero cells, Fisher variance and boundary refusals',()=>{
 const normal=ES.compute('OR',{ai:2,bi:98,ci:4,di:96});near(normal.yi,Math.log(2*96/(98*4)));near(normal.vi,1/2+1/98+1/4+1/96);
 const zero=ES.compute('OR',{ai:0,bi:100,ci:4,di:96});near(zero.yi,Math.log(0.5*96.5/(100.5*4.5)));
 const z=ES.compute('ZCOR',{ri:0.5,ni:20});near(z.yi,Math.atanh(0.5));near(z.vi,1/17);
 for(const ri of [-1,1])assert.throws(()=>ES.compute('ZCOR',{ri,ni:20}),/infinite z|zero sampling variance/);
 for(const xi of [0,20])finite(ES.compute('PLO',{xi,ni:20}),['yi','vi']);
});

test('large arm totals 1e12: rare-events GLMM computes without expanding participants',()=>{
 const rows=rareRows(3).map(r=>({...r,n_T:1e12,n_C:1e12}));const fit=Rare.fitCMAL(rows);assert.equal(fit.ok,true);finite(fit,['theta','se_theta']);
});

test('reordered studies and duplicate labels: pooled engines retain all rows',()=>{
 const labels=['Duplicate','Duplicate','C'],input=csv(y,se,labels),rev=input.split('\n').reverse().join('\n');
 near(aFit(input).mu,aFit(rev).mu);assert.equal(aFit(input).k,3);
 near(F.poolRE_PM(F.parseStudies(input).studies).mu,F.poolRE_PM(F.parseStudies(rev).studies).mu);
 near(H({yi:y,se},'pm').sum.mu,H({yi:[...y].reverse(),se:[...se].reverse()},'pm').sum.mu);
 const rows=M.parseStudies(y.map((v,i)=>`${labels[i]},${v},${se[i]},${i}`).join('\n')).studies;
 near(M.fitPM(rows).fit.b1,M.fitPM([...rows].reverse()).fit.b1);
 const rr=rareRows(3).map(r=>({...r,label:'Duplicate'}));near(Rare.fitCMAL(rr).theta,Rare.fitCMAL([...rr].reverse()).theta);
 const t=aRead('study,yi,sei\n'+input);assert.ok(t.checks.some(x=>x.code==='DUP_LABEL'));
});

test('RVE repeated cluster ids are intentional; row reordering preserves inference',()=>{
 const rows=rRows([...y,...y],[.01,.04,.09,.02,.05,.1],['A','B','C','A','B','C']);
 for(const method of ['fitCORR','fitHIER']) {
   const f=R[method](rows),r=R[method]([...rows].reverse());assert.equal(f.m_clusters,3);assert.equal(f.k_total,6);near(f.beta[0],r.beta[0]);near(f.se_robust[0],r.se_robust[0]);
 }
});

test('pubbias and GRADE Egger order invariance with varying and identical SEs',()=>{
 const rows=y.map((te,i)=>({te,se:se[i]}));for(const fn of ['eggerGeneric','beggMazumdar'])near(P[fn](rows).p,P[fn]([...rows].reverse()).p);
 near(Egger.eggerTest(y.map((y,i)=>({y,se:se[i]}))).p,Egger.eggerTest(y.map((y,i)=>({y,se:se[i]})).reverse()).p);
});

test('median batch order and duplicate study ids preserve each row',()=>{
 const rows=['Same,20,1,2,3,4,5','Same,30,2,4,6,8,10','C,40,3,6,9,12,15'];
 const a=mBatch(rows),b=mBatch([...rows].reverse()).reverse();assert.equal(a.length,3);a.forEach((r,i)=>{near(r.mean,b[i].mean);near(r.sd,b[i].sd);});
});

for(const n of [0,1,2,3,-1,1e-12])test(`median manual sample-size boundary n=${n}`,()=>{
 const r=mManual({n});if(n<2)assert.equal(r.refused,true);else assert.ok(r.estimates.every(r=>Number.isFinite(r.mean)&&Number.isFinite(r.sd)));
});

test('median non-numeric CSV and unordered quantiles refuse',()=>{
 assert.throws(()=>Med.ctx.M2MWorkflow.parseCSV('n,a,q1,m,q3,b\n20cats,1,2,3,4,5'),/not|number/);
 assert.equal(mManual({q1:'bad'}).refused,true);assert.equal(mManual({q1:4,q3:2}).refused,true);
});

test('grade valid risk endpoints, tiny risk and ordinary effect numbers',()=>{
 for(const assumed of ['0','1','0 per 1000','bad'])assert.equal(G.correspondingRiskDetail({assumed,effectType:'RR',effect:'.8',ciLo:'.6',ciHi:'1.2'}).text,null);
 assert.equal(G.correspondingRiskDetail({assumed:'5 per 1000000000000',effectType:'RR',effect:'.8',ciLo:'.6',ciHi:'1.2'}).text,'4 per 1,000,000,000,000 (3 to 6)');
 for(const effect of [-1,'bad'])assert.equal(G.correspondingRiskDetail({assumed:'10%',effectType:'RR',effect,ciLo:'.6',ciHi:'1.2'}).text,null);
});

test('grade-sof integrity zero/negative/text SE and extreme units',()=>{
 for(const s of [0,-1,'bad'])assert.equal(Egger.eggerTest(y.map(v=>({y:v,se:s}))),null);
 for(const scale of [1e-12,1e12]){
  const r=Egger.eggerTest(y.map((v,i)=>({y:v*scale,se:se[i]*scale})));
  finite(r,['intercept','se','p']);
  near(r.p,Egger.eggerTest(y.map((v,i)=>({y:v,se:se[i]}))).p);
 }
});
