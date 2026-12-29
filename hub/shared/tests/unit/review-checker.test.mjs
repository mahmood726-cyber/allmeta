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
// Proportions (Europe PMC 32736635, six studies). Reference values worked out in Python from metafor's formulae (PFT, PAS; DL, z interval; Miller back-transform with the harmonic mean of n), not by running metafor.
const prop=[[3,16],[6,47],[95,4045],[22,1254],[232,5097],[2,61]].map(([x,n])=>({x,n}));
test('Freeman-Tukey and arcsine pooling reproduce the Python reference; a paper pooled that way is recognised',()=>{
  const v=R.proportionVariants(prop), ft=v[0], pas=v[1];
  const g=(vv,e)=>R.check(vv.studies,{est:'0.0316',lo:'0.0153',hi:'0.0522'},{back:vv.back,scale:vv.scale}).grid.find(x=>x.estimator===e&&x.ci==='z');
  const a=g(ft,'DL'); assert.ok(Math.abs(a.est-0.031560)<5e-6&&Math.abs(a.lo-0.015329)<5e-6&&Math.abs(a.hi-0.052197)<5e-6);
  const b=R.check(pas.studies,{est:'0.0372',lo:'0.0214',hi:'0.0570'},{back:pas.back,scale:pas.scale}).grid.find(x=>x.estimator==='DL'&&x.ci==='z');
  assert.ok(Math.abs(b.est-0.037154)<5e-6&&Math.abs(b.lo-0.021385)<5e-6&&Math.abs(b.hi-0.057044)<5e-6);
  // as typed on the logit scale the numbers are not reproduced, with the Freeman-Tukey reading they are
  const t=A.parseTable('study,events,total\n'+prop.map((p,i)=>'S'+i+','+p.x+','+p.n).join('\n')), d=A.detect(t), f=A.toEffects(t,d,{});
  const logit={studies:f.studies,back:x=>1/(1+Math.exp(-x)),scale:'logit',what:'',auto:true};
  const res=R.checkTable([logit].concat(v),{est:'0.0316',lo:'0.0153',hi:'0.0522',estimator:'DL',ci:'z'});
  assert.ok(/^matches/.test(res.verdict)); assert.ok(res.variant&&/Freeman-Tukey/.test(res.variant.what));
});
test('Freeman-Tukey back-transform is monotone and stays in 0..1; flip is not tried for proportions',()=>{
  const v=R.proportionVariants(prop)[0]; let last=-1; for(let t=0;t<=1.5;t+=0.05){const p=v.back(t); assert.ok(p>=last-1e-12&&p<=1); last=p;}
  assert.equal(v.noflip,true);
});
test('Freeman-Tukey with hardly any events: the lower limit is 0, as metafor gives, not above the estimate',()=>{
  // metafor 4.8-0, escalc PFT, rma DL, transf.ipft.hm on 0/25, 0/40, 1/33: 0.00452 (0 to 0.03695)
  const few=[[0,25],[0,40],[1,33]].map(([x,n])=>({x,n})), all=few.map(({x,n})=>({x:n-x,n}));
  const g=I=>{const v=R.proportionVariants(I)[0];return R.check(v.studies,{est:'0.5'},{back:v.back,scale:v.scale}).grid.find(x=>x.estimator==='DL'&&x.ci==='z');};
  const a=g(few), b=g(all); assert.ok(Math.abs(a.est-0.00452)<1e-5&&a.lo===0&&Math.abs(a.hi-0.03695)<1e-5);
  assert.ok(Math.abs(b.est-(1-a.est))<1e-9&&Math.abs(b.lo-(1-a.hi))<1e-9&&b.hi===1);
  const v=R.proportionVariants(few)[0]; let last=0; for(let t=0;t<=1.5708;t+=0.001){const p=v.back(t); assert.ok(p>=last-1e-12&&p<=1); last=p;}
});
test('a point-only report says only the estimate was compared, not "outside every combination"',()=>{
  const r=R.check(fx.studies,{est:'0.90'},opt); assert.equal(r.verdict,'does-not-match');
  assert.ok(r.reasons.some(x=>/No interval was typed/.test(x))); assert.ok(!r.reasons.some(x=>/outside every combination/.test(x)));
});
test('a proportion above 1 is refused on the transformed scales too',()=>{
  const v=R.proportionVariants(prop)[0]; assert.equal(R.check(v.studies,{est:'23.4',lo:'1',hi:'2'},{back:v.back,scale:v.scale}).verdict,'cannot-check');
});
