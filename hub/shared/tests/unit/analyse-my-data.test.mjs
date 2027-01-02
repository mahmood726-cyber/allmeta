import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js');
const EX=require('../../../../analyse-my-data/examples.js');
const core=require('../../../../shared/ma-core.js');
const P=require('../../../../shared/analysis-plan.js');
require('../../../../shared/analysis-plan-pairwise.js');
const Package=require('../../../../shared/plan-package.js');

test('ambiguous comma groups require a decimal convention, except in semicolon tables',()=>{
  // Least surprising rule: never guess whether 1,000 means 1 or 1000 in TSV or a single column.
  // Semicolons explicitly retain the existing decimal-comma convention.
  for(const raw of ['study\tyi\tsei\nA\t1,000\t100\nB\t2,000\t100','yi\n1,000\n2,000','study,yi,sei\nA,"1,000",100\nB,"2,000",100']) {
    const t=A.parseTable(raw), d=A.detect(t);
    assert.ok(A.validate(t,d).some(f=>f.severity==='error' && /decimal convention/i.test(f.msg)));
    assert.equal(A.toEffects(t,d,{}).studies.length,0);
  }
  const t=A.parseTable('study;yi;sei\nA;1,000;0,100\nB;2,000;0,100'), fx=A.toEffects(t,A.detect(t),{});
  assert.equal(fx.studies[0].yi,1000/1000);
  assert.ok(Math.abs(fx.studies[0].vi-(100/1000)**2)<1e-12);
});

test('clear decimal commas are read in tab-separated tables, and settle 1,125 beside them',()=>{
  const ys=raw=>{const t=A.parseTable(raw),d=A.detect(t);return A.toEffects(t,d,{}).studies.map(s=>s.yi);};
  assert.deepEqual(ys('study\tyi\tsei\nA\t0,125\t0,210\nB\t-0,333\t0,205'),[0.125,-0.333]);
  assert.deepEqual(ys('study\tyi\tsei\nA\t1,125\t0,21\nB\t0,333\t0,205'),[1.125,0.333]);
  // decimal points in the same table: 1,125 is still not guessed
  assert.deepEqual(ys('study\tyi\tsei\nA\t1,125\t0.21\nB\t0.333\t0.205'),[0.333]);
});

test('a moderator column keeps its decimal commas and typographic minus signs as numbers',()=>{
  for(const [raw,first] of [['study;yi;sei;age\nA;0,1;0,2;54,3\nB;0,3;0,2;60,1\nC;0,2;0,1;48,5\nD;0,5;0,2;66,2','54.3'],
    ['study,yi,sei,temp\nA,0.1,0.2,\u22125\nB,0.3,0.2,\u22123\nC,0.2,0.1,4\nD,0.5,0.2,6','-5']]) {
    const t=A.parseTable(raw), m=P.design(t,A.detect(t)).moderators;
    assert.equal(t.rows[0][3],first); assert.deepEqual(m.map(x=>x.kind),['number']);
  }
});

test('a stray or unclosed quote spoils its own row only and the row is reported',()=>{
  for(const first of ['A 5" catheter','"A']) {
    const t=A.parseTable('study,yi,sei\n'+first+',0.1,0.2\nB,0.3,0.2\nC,0.2,0.1'), d=A.detect(t), fx=A.toEffects(t,d,{});
    assert.deepEqual(fx.studies.map(s=>s.label),['B','C']); assert.equal(fx.dropped.length,1);
    assert.ok(A.validate(t,d).some(f=>f.code==='ROW_WIDTH'));
  }
});

test('percent events are excluded until percent-to-count conversion is confirmed',()=>{
  const raw='study,events,total\nA,10%,200\nB,20%,300', t=A.parseTable(raw), d=A.detect(t);
  assert.ok(A.validate(t,d).some(f=>f.code==='PERCENT' && f.severity==='error'));
  const fx=A.toEffects(t,d,{}); assert.equal(fx.studies.length,0);
  assert.ok(fx.dropped.every(r=>/percent.*confirm/i.test(r.reason)));
  const confirmed=A.parseTable(A.withReading(raw,{columns:{kind:'proportion',label:'study',events:'events',total:'total',counts:'percent'},rows:[]}));
  const f=A.toEffects(confirmed,A.detect(confirmed),{}), events=Math.round(10*200/100);
  assert.ok(Math.abs(f.studies[0].yi-Math.log(events/(200-events)))<1e-12);
  assert.ok(Math.abs(f.studies[0].vi-(1/events+1/(200-events)))<1e-12);
});

test('decimal normalisation preserves numeric-looking study identifiers',()=>{
  const t=A.parseTable('study;yi;sei\n1,000;0,1;0,2\n1.000;0,3;0,2'), d=A.detect(t), fx=A.toEffects(t,d,{});
  assert.deepEqual(fx.studies.map(s=>s.label),['1,000','1.000']);
  assert.ok(!A.validate(t,d).some(f=>f.code==='DUP_LABEL'));
  assert.ok(Math.abs(fx.studies[0].vi-(2/10)**2)<1e-12);
});

test('quoted multiline fields form one record and retain escaped quotes',()=>{
  const t=A.parseTable('# Note: "quoted fields may span lines\nstudy,yi,sei\n"A\nTrial",1,.1\n"B ""Trial""",2,.2'), fx=A.toEffects(t,A.detect(t),{});
  assert.deepEqual(fx.studies.map(s=>s.label),['A\nTrial','B "Trial"']);
  assert.equal(fx.dropped.length,0);
  const an=A.analyse(fx,{method:'FE',knha:false}), weights=[1/(1/10)**2,1/(2/10)**2];
  assert.ok(Math.abs(an.mu-(weights[0]+2*weights[1])/(weights[0]+weights[1]))<1e-12);
});

test('leading plus is accepted for decimal commas',()=>{
  const t=A.parseTable('study;yi;sei\nA;+0,25;+0,1\nB;+0,50;+0,2'), d=A.detect(t), fx=A.toEffects(t,d,{});
  assert.ok(!A.validate(t,d).some(f=>f.severity==='error'));
  assert.equal(fx.studies[0].yi,25/100);
  assert.ok(Math.abs(fx.studies[0].vi-(1/10)**2)<1e-12);
});

test('exported text and HTML disclose exclusions with count, labels and reasons',()=>{
  const t=A.parseTable('study,yi,sei\nA,1,.1\nB,2,.2\nInvalid SE,3,0\nInvalid input,oops,.3'), d=A.detect(t), plan=P.propose(P.design(t,d));
  P.setOption(plan,'main','model','common');
  const out=P.run(plan,t,d), result=out.results.find(r=>r.id==='main');
  const weights=[1/.1**2,1/.2**2];
  assert.ok(Math.abs(result.fit.mu-(weights[0]+2*weights[1])/(weights[0]+weights[1]))<1e-12);
  const ctx={name:'Input exclusions',table:t,det:d,plan,out,script:'',figs:[]};
  for(const text of [Package.resultsText(out).join('\n'),Package.report(ctx)]) {
    assert.match(text,/2 rows (?:were )?excluded/i);
    assert.match(text,/Invalid SE[^\n]*standard error/i);
    assert.match(text,/Invalid input[^\n]*invalid|Invalid input[^\n]*non-numeric/i);
  }
});
const run=(k,opts)=>{const t=A.parseTable(EX[k].text),d=A.detect(t),f=A.validate(t,d);return {t,d,f,fx:d.type&&!['dta','network','dose-response'].includes(d.type)?A.toEffects(t,d,opts||{}):null};};

test('each example is recognised as the right kind of data (9 types)',()=>{
  const want={'binary-bcg':'binary',continuous:'continuous','effect-se':'effect-se','effect-ci-hr':'effect-ci',correlation:'correlation',dta:'dta',network:'network','dose-response':'dose-response',proportion:'proportion',messy:'binary'};
  for(const [k,t] of Object.entries(want)) assert.equal(run(k).d.type,t,k);
});
test('clean examples raise no error-level finding',()=>{
  for(const k of ['binary-bcg','continuous','effect-se','effect-ci-hr','correlation','dta','network','dose-response','proportion']) assert.deepEqual(run(k).f.filter(x=>x.severity==='error'),[],k);
});
test('BCG vaccine trials reproduce the published metafor result (REML, RR): -0.7145 (SE 0.1798), tau2 0.3132, I2 92.2',()=>{
  const {fx}=run('binary-bcg',{measure:'RR'}), an=A.analyse(fx,{knha:false});
  assert.equal(an.k,13);
  assert.ok(Math.abs(an.mu+0.7145)<5e-5,'mu '+an.mu); assert.ok(Math.abs(an.se-0.1798)<5e-5,'se '+an.se);
  assert.ok(Math.abs(an.tau2-0.3132)<5e-5,'tau2 '+an.tau2); assert.ok(Math.abs(an.I2-92.2)<0.05,'I2 '+an.I2);
});
test('binary effects equal the shared fragility engine escalc (same convention)',()=>{
  const F=require('../../../../shared/fragility.js');
  for(const m of ['OR','RR','RD']) for(const row of [[4,119,11,128],[0,50,3,47],[5,0,2,40]]){
    const a=A._escalcBinary(...row,m), b=F._escalc(...row,m,false); assert.ok(Math.abs(a.yi-b.yi)<1e-12&&Math.abs(a.vi-b.vi)<1e-12);
  }
});
test('continuous SMD uses Hedges g with the metafor variance',()=>{
  const t=A.parseTable('study,m1,sd1,n1,m2,sd2,n2\nA,10,2,20,8,2,20\nB,9,3,30,8.5,3,30'), d=A.detect(t), fx=A.toEffects(t,d,{});
  assert.equal(d.type,'continuous');
  const J=0.980110402130950 /* metafor cmicalc(38), exact gamma form */, g=J*(2/2); // exact metafor J for m = 38 (cmicalc)
  assert.ok(Math.abs(fx.studies[0].yi-g)<1e-12);
  assert.ok(Math.abs(fx.studies[0].vi-(1/20+1/20+g*g/(2*40)))<1e-12);
});
test('confidence limits become standard errors on the log scale for ratios, linear otherwise',()=>{
  const t=A.parseTable('study,HR,lower,upper\nA,0.8,0.6,1.07\nB,0.9,0.7,1.16'), fx=A.toEffects(t,A.detect(t),{});
  assert.ok(Math.abs(fx.studies[0].yi-Math.log(0.8))<1e-12);
  assert.ok(Math.abs(Math.sqrt(fx.studies[0].vi)-(Math.log(1.07)-Math.log(0.6))/(2*1.959963984540054))<1e-12);
  assert.equal(fx.scale,'log'); assert.equal(fx.measure,'HR');
  const t2=A.parseTable('study,effect,lower,upper\nA,0.5,0.1,0.9\nB,0.4,0.0,0.8'), f2=A.toEffects(t2,A.detect(t2),{}); assert.equal(f2.scale,'identity');
});
test('correlations pool on Fisher z and are shown back as r',()=>{
  const {fx}=run('correlation'), an=A.analyse(fx,{}); assert.equal(fx.scale,'fisher'); assert.ok(an.shown.est>0&&an.shown.est<1);
  assert.ok(Math.abs(fx.studies[0].yi-Math.atanh(0.32))<1e-12&&Math.abs(fx.studies[0].vi-1/82)<1e-12);
});
test('the messy example is caught: duplicate label and row, events above total, non-numeric, zero cells',()=>{
  const codes=run('messy').f.map(x=>x.code);
  for(const c of ['DUP_LABEL','DUP_ROW','EVENTS_GT_TOTAL','NON_NUMERIC','ZERO_CELLS']) assert.ok(codes.includes(c),c+' in '+codes);
  const {fx}=run('messy'); assert.ok(fx.dropped.length>=2,'bad rows are left out, not guessed');
});
test('other checks: SD of zero, SE not positive, correlation of 1, CI not around estimate, percent signs, decimal commas',()=>{
  let t=A.parseTable('study,m1,sd1,n1,m2,sd2,n2\nA,1,0,20,2,2,20\nB,1,1,30,2,2,30'); assert.ok(A.validate(t,A.detect(t)).some(x=>x.code==='SD_NOT_POSITIVE'));
  t=A.parseTable('study,yi,sei\nA,0.1,0\nB,0.2,0.1'); assert.ok(A.validate(t,A.detect(t)).some(x=>x.code==='SE_NOT_POSITIVE'));
  t=A.parseTable('study,r,n\nA,1,50\nB,0.2,60'); assert.ok(A.validate(t,A.detect(t)).some(x=>x.code==='R_OUT_OF_RANGE'));
  t=A.parseTable('study,HR,lower,upper\nA,0.8,0.9,1.2\nB,0.9,0.7,1.1'); assert.ok(A.validate(t,A.detect(t)).some(x=>x.code==='CI_NOT_AROUND_ESTIMATE'));
  t=A.parseTable('study,events,total\nA,12%,80\nB,3,40'); assert.ok(A.validate(t,A.detect(t)).some(x=>x.code==='PERCENT'));
  t=A.parseTable('study;yi;sei\nA;0,25;0,1\nB;0,30;0,2'); assert.equal(A.detect(t).type,'effect-se'); assert.equal(Number(t.rows[0][1]),0.25);
});
test('an outlier is flagged, an ordinary set is not',()=>{
  const t=A.parseTable('study,yi,sei\nA,0.1,0.1\nB,0.12,0.1\nC,0.08,0.1\nD,0.11,0.1\nE,0.09,0.1\nF,2.5,0.1'); assert.ok(A.validate(t,A.detect(t)).some(x=>x.code==='OUTLIER'));
  assert.ok(!run('effect-se').f.some(x=>x.code==='OUTLIER'));
});
test('data that cannot be recognised says so and lists what was expected',()=>{
  const t=A.parseTable('foo,bar\n1,2\n3,4'), d=A.detect(t); assert.equal(d.type,null); assert.match(d.reasons[0],/Expected columns/);
});
test('routing: network, dta, dose-response go to the page that can analyse them; rare events go to the exact method',()=>{
  const page=k=>{const r=run(k);return A.recommend(r.d,r.fx,null,r.f).primary.page;};
  assert.equal(page('network'),'nma'); assert.equal(page('dta'),'hsroc'); assert.equal(page('dose-response'),'dose-response-ma');
  assert.equal(page('correlation'),'correlation-ma'); assert.equal(page('proportion'),'proportion-ma'); assert.equal(page('binary-bcg'),'forest-plot');
  const t=A.parseTable('study,e1,n1,e0,n0\nA,0,50,2,50\nB,0,40,1,45\nC,1,60,0,58\nD,0,30,3,30'), d=A.detect(t), fx=A.toEffects(t,d,{});
  assert.equal(A.recommend(d,fx,null,[]).primary.page,'exact-rare-events');
});
test('few studies: caution given, funnel page not suggested below 10 studies',()=>{
  const t=A.parseTable('study,yi,sei\nA,0.1,0.1\nB,0.2,0.2\nC,0.0,0.1\nD,0.3,0.2'), d=A.detect(t), fx=A.toEffects(t,d,{}), rec=A.recommend(d,fx,null,[]);
  assert.ok(rec.cautions.some(c=>/Fewer than 5/.test(c))); assert.ok(!rec.also.some(a=>a.page==='funnel-plot'));
  const r6=run('effect-se'), rec6=A.recommend(r6.d,r6.fx,null,r6.f); assert.ok(rec6.cautions.some(c=>/Fewer than 10/.test(c))&&!rec6.cautions.some(c=>/Fewer than 5/.test(c)));
  const rb=run('binary-bcg',{measure:'OR'}), rr=A.recommend(rb.d,rb.fx,null,rb.f); assert.ok(rr.also.some(a=>a.page==='funnel-plot'));
});
test('analysis equals ma-core REML + Hartung-Knapp, with t(k-1) prediction interval, and needs 2 studies',()=>{
  const {fx}=run('effect-se'), an=A.analyse(fx,{});
  const f=core.pool(fx.studies.map(s=>s.yi),fx.studies.map(s=>s.vi),{method:'REML',knha:true,knhaFloor:true}), pi=core.predictionInterval({mu:f.mu,se:f.se,tau2:f.tau2,k:6});
  assert.equal(an.lo,f.ciLo); assert.equal(an.hi,f.ciHi); assert.equal(an.pi.lo,pi.lo);
  assert.throws(()=>A.analyse({studies:[fx.studies[0]],scale:'identity'},{}),RangeError);
});
test('plain-language text states the interval, the null, heterogeneity and a no-causation caveat; methods text names settings and is honest about R',()=>{
  const {fx}=run('binary-bcg',{measure:'OR'}), an=A.analyse(fx,{}), txt=A.interpret(fx,an).join(' ');
  assert.match(txt,/pooled odds ratio is 0\.\d+/); assert.match(txt,/excludes 1/); assert.match(txt,/prediction interval/); assert.match(txt,/does not by itself show cause/);
  const m=A.methodsText(fx,an,{}); assert.match(m,/REML/); assert.match(m,/Hartung-Knapp/); assert.match(m,/not been checked against R/);
  assert.match(A.methodsText(fx,an,{verified:true}),/checked in the browser against R/);
  const ci=run('effect-se'); const a2=A.analyse(ci.fx,{}); assert.match(A.interpret(ci.fx,a2).join(' '),/includes 0|excludes 0/);
});
test('R script is runnable-looking metafor code for each pairwise type and the check script ends in a MATCH/MISMATCH verdict',()=>{
  for(const [k,fn] of [['binary-bcg','measure = "OR"'],['continuous','measure = "SMD"'],['correlation','ZCOR'],['proportion','PLO'],['effect-se','yi = yi']]){
    const r=run(k), an=A.analyse(r.fx,{}), s=A.rScript(r.t,r.d,r.fx,an), c=A.rCheckScript(r.t,r.d,r.fx,an);
    assert.ok(s.includes('library(metafor)')&&s.includes(fn)&&s.includes('test = "knha"'),k); assert.ok(/MATCH %d\/%d/.test(c)&&/MISMATCH/.test(c),k);
    assert.ok(!/NaN|undefined/.test(s+c),k+' has NaN/undefined');
  }
});
test('studies handed to other pages use the log scale for ratios (ma-studies-v1)',()=>{
  const {fx}=run('binary-bcg',{measure:'OR'}), b=A.busStudies(fx); assert.equal(b.length,13); assert.ok(Math.abs(b[0].est-fx.studies[0].yi)<1e-15&&Math.abs(b[0].se-Math.sqrt(fx.studies[0].vi))<1e-15);
});

test('study,ri,ni is read as correlations (ni is the total sample size)',()=>{
  const t=A.parseTable('study,ri,ni\nA,0.3,40\nB,0.4,60'), d=A.detect(t);
  assert.equal(d.type,'correlation'); assert.equal(A.toEffects(t,d,{}).studies.length,2);
});
test('events,ni is read as proportions',()=>{
  const t=A.parseTable('study,events,ni\nA,3,40\nB,9,60'), d=A.detect(t);
  assert.equal(d.type,'proportion'); assert.equal(A.toEffects(t,d,{}).studies.length,2);
});
test('two means and SDs with one n column: the page asks what n counts; as the size of each group it is used for both arms',()=>{
  const raw='study,m1,sd1,m0,sd0,n\nA,10,2,8,2,20\nB,9,3,8.5,3,30', q=A.detect(A.parseTable(raw));
  assert.equal(q.type,null); assert.equal(q.ask,'people');
  const t=A.parseTable(A.withReading(raw,{columns:{kind:'continuous',label:'study',m1:'m1',sd1:'sd1',n1:'n',m0:'m0',sd0:'sd0',n0:'n'},rows:[]})), d=A.detect(t);
  assert.equal(d.type,'continuous');
  const fx=A.toEffects(t,d,{}); assert.equal(fx.studies.length,2);
  assert.ok(Math.abs(fx.studies[0].vi-(1/20+1/20+fx.studies[0].yi**2/(2*40)))<1e-12);
});
test('the R script follows the Knapp-Hartung setting of the analysis; irr headers are detected',()=>{
  const t=A.parseTable('study,irr,lower,upper\nA,0.8,0.6,1.07\nB,0.9,0.7,1.16'), d=A.detect(t), fx=A.toEffects(t,d,{});
  assert.equal(d.type,'effect-ci'); assert.equal(fx.scale,'log');
  assert.match(A.rScript(t,d,fx,A.analyse(fx,{})),/test = "knha"/);
  assert.match(A.rScript(t,d,fx,A.analyse(fx,{knha:false})),/test = "z"/);
});
test('studies handed to other pages name their measure, so the next page does not guess (ma-studies-v1)',()=>{
  assert.ok(A.busStudies(run('binary-bcg',{measure:'OR'}).fx).every(s=>s.measure==='OR'));
  assert.ok(A.busStudies(run('binary-bcg',{measure:'RR'}).fx).every(s=>s.measure==='RR'));
  assert.ok(A.busStudies(run('continuous',{measure:'SMD'}).fx).every(s=>s.measure==='SMD'));
  assert.ok(A.busStudies(run('effect-se').fx).every(s=>!('measure' in s)), 'a generic effect/SE set names no measure');
});

test('a rare-event pooled proportion is not printed as 0.000 (0.000 to 0.000)',()=>{
  // 7 events in 28 000 people: pooled proportion about 0.00026 (0.00016 to 0.00041)
  const t=A.parseTable('study,events,total\nA,1,5000\nB,2,8000\nC,1,6000\nD,3,9000'), d=A.detect(t), fx=A.toEffects(t,d,{}), an=A.analyse(fx,{});
  assert.ok(an.shown.est<0.001&&an.shown.est>0.0002);
  const txt=A.interpret(fx,an)[0];
  assert.ok(!/ 0\.000[ )]/.test(txt),txt);
  assert.match(txt,/is 0\.00026 \(95% CI 0\.000\d+ to 0\.000[1-9]\d*\)/); // the limits themselves depend on the Hartung-Knapp floor (#1486)
  assert.equal(A._fmt(0),'0.000'); assert.equal(A._fmt(0.5),'0.500'); assert.equal(A._fmt(-0.00012),'-0.00012');
  const src=require('fs').readFileSync(new URL('../../../../analyse-my-data/page.js',import.meta.url),'utf8');
  assert.match(src,/function fmt\(x\)[^\n]*toPrecision\(2\)/);
});
test('a study with an SD of 0 in one group is kept with a warning, as metafor keeps it; 0 in both groups is not usable',()=>{
  const t=A.parseTable('study,m1,sd1,n1,m0,sd0,n0\nA,10,2,20,11,2,20\nB,9,0,15,10.5,2,18\nC,8,2.5,30,8.6,2.2,28\nD,3,0,20,2,0,20'), d=A.detect(t), fx=A.toEffects(t,d,{measure:'MD'});
  assert.deepEqual(fx.studies.map(s=>s.label),['A','B','C']); assert.ok(Math.abs(fx.studies[1].vi-4/18)<1e-15);
  const f=A.validate(t,d).filter(x=>x.code==='SD_NOT_POSITIVE'); assert.deepEqual(f.map(x=>[x.severity,x.rows]),[['warn',[2]],['error',[4]]]);
  // metafor 4.8-0: escalc(measure="SMD") gives the same three effects
  const g=A.toEffects(t,d,{measure:'SMD'}).studies[1]; assert.ok(Math.abs(g.yi- -0.9880501278584777)<1e-9 && Math.abs(g.vi-0.1370137836640579)<1e-9);
});
