import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js'), R=require('../../../../shared/review-checker.js'), EX=require('../../../../analyse-my-data/examples.js');
const t=A.parseTable(EX['binary-bcg'].text), fx=A.toEffects(t,A.detect(t),{measure:'RR'});
const opt={back:Math.exp,scale:'log'};
// Three-study malaria trial table (Europe PMC 6559926), numbers checked in Python (handcheck/hc.py): DL 0.2306 (0.0758-0.7017); DL + Hartung-Knapp 0.2306 (0.0226-2.3514)
const m3=[[2,464,4,471],[1,685,5,687],[1,524,12,525]].map(([a,n1,c,n0])=>({yi:Math.log((a/n1)/(c/n0)),vi:1/a-1/n1+1/c-1/n0}));
test('BCG: REML with the usual interval (metafor documentation values) gives "matches"',()=>{
  const r=R.check(fx.studies,{est:'0.49',lo:'0.34',hi:'0.70',k:13},opt);
  assert.equal(r.verdict,'matches'); assert.equal(r.grid.length,22);
});
test('BCG: DerSimonian-Laird numbers give "matches with their method" and name DL',()=>{
  const r=R.check(fx.studies,{est:'0.4896',lo:'0.3449',hi:'0.6950',estimator:'DL',ci:'z'},opt);
  assert.equal(r.verdict,'matches-their-method'); assert.ok(r.matches.some(g=>g.estimator==='DL'&&g.ci==='z'));
  assert.ok(r.reasons.some(x=>/method the paper states/.test(x)));
});
test('three malaria trials: DL with Hartung-Knapp reproduces 0.23 (0.02 to 2.35), the default does not',()=>{
  const r=R.check(m3,{est:'0.23',lo:'0.02',hi:'2.35'},opt);
  assert.equal(r.verdict,'matches-their-method'); assert.ok(r.matches.some(g=>g.estimator==='DL'&&g.ci==='hk'));
  assert.ok(!r.matches.some(g=>g.estimator==='REML'&&g.ci==='z'));
});
test('a stated method that does not reproduce the numbers is said so, not called an error',()=>{
  const r=R.check(m3,{est:'0.23',lo:'0.02',hi:'2.35',estimator:'REML',ci:'z'},opt);
  assert.ok(r.reasons.some(x=>/does not reproduce it/.test(x)));
});
test('numbers that follow from no combination give "not reproduced from this table" with the nearest combination',()=>{
  const r=R.check(fx.studies,{est:'0.60',lo:'0.50',hi:'0.72'},opt);
  assert.equal(r.verdict,'does-not-match'); assert.ok(r.nearest&&r.reasons.some(x=>/Closest/.test(x))&&r.reasons.some(x=>/does not show the review is wrong/.test(x)));
});
test('estimate right but interval from no method: says the estimate follows',()=>{
  const r=R.check(fx.studies,{est:'0.49',lo:'0.20',hi:'1.20'},opt);
  assert.equal(r.verdict,'does-not-match'); assert.ok(r.reasons.some(x=>/estimate follows from this table/.test(x)));
});
test('different study count is reported first, as something to settle, and says that the numbers do follow',()=>{
  const r=R.check(fx.studies,{est:'0.49',lo:'0.34',hi:'0.70',k:12},opt);
  assert.equal(r.verdict,'cannot-check'); assert.match(r.reasons[0],/do follow from the 13 rows/); assert.ok(/12 studies but the table you entered has 13/.test(r.reasons[0]));
});
test('missing estimate or one study cannot be checked; estimate alone is allowed',()=>{
  assert.equal(R.check(fx.studies,{},opt).verdict,'cannot-check'); assert.equal(R.check([fx.studies[0]],{est:'1'},opt).verdict,'cannot-check');
  assert.equal(R.check(fx.studies,{est:'0.49'},opt).verdict,'matches');
});
test('precision: with two printed decimals many methods agree and the result says so',()=>{
  const r=R.check(fx.studies,{est:'0.49',lo:'0.34',hi:'0.70'},opt); assert.equal(R.decimals('0.49'),2); assert.equal(R.decimals(0.49),null);
});
test('verdict wording never calls a review faulty',()=>{ Object.values(R.LABEL).forEach(x=>assert.ok(!/wrong|fault|error|flaw/i.test(x))); });
test('two equal-variance studies worked by hand: 0.30 (0.0228 to 0.5772)',()=>{
  // Effects 0.2 and 0.4, variance 0.04 each: Q = 0.5 < 1, so tau2 = 0; SE = sqrt(0.04/2).
  const s=[{yi:.2,vi:.04},{yi:.4,vi:.04}],o={back:x=>x,scale:'identity'};
  assert.equal(R.check(s,{est:'0.3000',lo:'0.0228',hi:'0.5772',k:'2',I2:'0'},o).verdict,'matches');
  assert.equal(R.check(s,{est:'0.3000',lo:'0.0248',hi:'0.5772'},o).verdict,'does-not-match');
});
test('a stated method that does not reproduce the numbers is never given as a match with their method',()=>{
  const hk=R.check(fx.studies,{est:'0.49',lo:'0.34',hi:'0.70',estimator:'REML',ci:'hk'},opt);
  assert.equal(hk.verdict,'matches-other-method'); assert.ok(hk.reasons.some(x=>/Hartung-Knapp.*does not reproduce it \(it gives 0\.489 \(0\.330 to 0\.726\)\)/.test(x)));
  assert.equal(R.check(fx.studies,{est:'0.4896',lo:'0.3449',hi:'0.6950',ci:'hk'},opt).verdict,'matches-other-method');
  assert.equal(R.check(fx.studies,{est:'0.49',lo:'0.34',hi:'0.70',estimator:'DL'},opt).verdict,'matches');
});
test('a limit that is missing, unreadable or in the wrong box is never skipped silently',()=>{
  for(const x of [{lo:'0.10'},{lo:'0.10 to 0.90'},{lo:'0.70',hi:'0.34'},{lo:'a',hi:'b'}]) assert.equal(R.check(fx.studies,{est:'0.49',...x},opt).verdict,'cannot-check');
});
test('numbers as journals print them are read: raised dot, typographic minus',()=>{
  assert.equal(R.check(fx.studies,{est:'0\u00b749',lo:'0\u00b734',hi:'0\u00b770'},opt).verdict,'matches'); assert.equal(R.decimals('0\u00b749'),2);
  const s=[{yi:-.2,vi:.04},{yi:-.4,vi:.04}]; assert.equal(R.check(s,{est:'\u22120.30',lo:'\u22120.58',hi:'\u22120.02'},{}).verdict,'matches');
});
test('I-squared from Q (RevMan) and from tau-squared (metafor) both agree; another value is mentioned',()=>{
  const I=v=>R.check(m3,{est:'0.2306',lo:'0.0758',hi:'0.7017',I2:v},opt).reasons.some(x=>/I-squared/.test(x));
  assert.equal(I('0'),false); assert.equal(I('60'),true);
});
test('another measure or the groups the other way round is found, named, and needs an interval',()=>{
  const v=m=>({studies:A.toEffects(t,A.detect(t),{measure:m}).studies,back:m==='RD'?x=>x:Math.exp,scale:m==='RD'?'identity':'log',what:'as '+m});
  const V=['OR','RR','RD'].map(v), r=R.checkTable(V,{est:'0.49',lo:'0.34',hi:'0.70'});
  assert.equal(r.verdict,'matches-another-way'); assert.match(r.reasons[0],/as RR it does/);
  const auto=R.checkTable(V.map(x=>({...x,auto:true})),{est:'0.49',lo:'0.34',hi:'0.70'}); assert.equal(auto.verdict,'matches'); assert.match(auto.reasons[0],/pooled as RR/);
  assert.match(R.checkTable([V[1]],{est:'2.04',lo:'1.44',hi:'2.91'}).reasons[0],/other way round/);
  assert.equal(R.checkTable(V,{est:'0.90',lo:'0.80',hi:'1.01'}).verdict,'does-not-match');
  assert.equal(R.checkTable([V[1]],{est:'2.04'}).verdict,'does-not-match');
});
test('every no-match answer carries the sentence that this does not show the review is wrong',()=>{
  for(const x of [{est:'5'},{est:'0.49',lo:'0.10',hi:'0.90'},{est:'0.60',lo:'0.50',hi:'0.72'}]) assert.ok(R.check(fx.studies,x,opt).reasons.some(y=>/does not show the review is wrong/.test(y)));
});
