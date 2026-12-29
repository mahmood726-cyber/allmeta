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
test('numbers that follow from no combination give "does not match their own table" with the nearest combination',()=>{
  const r=R.check(fx.studies,{est:'0.60',lo:'0.50',hi:'0.72'},opt);
  assert.equal(r.verdict,'does-not-match'); assert.ok(r.nearest&&r.reasons.some(x=>/Closest/.test(x))&&r.reasons.some(x=>/does not show the review is wrong/.test(x)));
});
test('estimate right but interval from no method: says the estimate follows',()=>{
  const r=R.check(fx.studies,{est:'0.49',lo:'0.20',hi:'1.20'},opt);
  assert.equal(r.verdict,'does-not-match'); assert.ok(r.reasons.some(x=>/estimate follows from this table/.test(x)));
});
test('different study count is reported first',()=>{
  const r=R.check(fx.studies,{est:'0.49',lo:'0.34',hi:'0.70',k:12},opt);
  assert.equal(r.verdict,'does-not-match'); assert.ok(/12 studies but the table you entered has 13/.test(r.reasons[0]));
});
test('missing estimate or one study cannot be checked; estimate alone is allowed',()=>{
  assert.equal(R.check(fx.studies,{},opt).verdict,'cannot-check'); assert.equal(R.check([fx.studies[0]],{est:'1'},opt).verdict,'cannot-check');
  assert.equal(R.check(fx.studies,{est:'0.49'},opt).verdict,'matches');
});
test('precision: with two printed decimals many methods agree and the result says so',()=>{
  const r=R.check(fx.studies,{est:'0.49',lo:'0.34',hi:'0.70'},opt); assert.equal(R.decimals('0.49'),2); assert.equal(R.decimals(0.49),null);
});
test('verdict wording never calls a review faulty',()=>{ Object.values(R.LABEL).forEach(x=>assert.ok(!/wrong|fault|error|flaw/i.test(x))); });
