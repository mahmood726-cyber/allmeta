import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), P=require('../../../../shared/methods-panel.js');
const build=s=>require('../../../../'+s+'/methods-panel.js');
const text=(s,r,m)=>P.build(build(s)(r,m)).text;
const pages=['mh-peto','limit-ma','exact-rare-events','mcid','powerma','fragility','benford-screen','p-curve'];
const unused={pubBias:{test:'egger'},egger:{p:NaN},deeks:null};
const noBias=t=>assert.doesNotMatch(t,/Egger|Deeks/);
const noVariance=t=>assert.doesNotMatch(t,/tau-squared|between-study variance|DerSimonian|REML|Paule-Mandel/);
for(const s of pages)test(s+' refuses absent completed result',()=>assert.ok(build(s)(null).blocked));
// Deliberate reporting fixtures, not research findings. Branches match the actual page engines.
test('MH/Peto common effects: RD/RR omit unused Peto and every variance estimator',()=>{
 const r={k:3,measure:'OR',mh_est:0.234567,mh_lo:0.1,mh_hi:0.4,peto_est:0.3,peto_lo:0.2,peto_hi:0.5,...unused};
 let t=text('mh-peto',r,{decimals:5});assert.match(t,/Peto odds ratio/);assert.match(t,/0.23457/);noVariance(t);noBias(t);
 for(const measure of ['RD','RR']) {t=text('mh-peto',{...r,measure});assert.doesNotMatch(t,/Peto/);noVariance(t);noBias(t);}
 assert.doesNotMatch(text('mh-peto',{...r,peto_lo:null}),/Peto/);
 assert.ok(build('mh-peto')({...r,mh_est:null}).blocked);
});
test('Limit fit retains tiny-unit precision; absent diagnostics never become bias tests',()=>{
 const r={k:4,limit_est:0.000023456,limit_ci_lo:0.00001,limit_ci_hi:0.00004,G_squared:null,...unused};
 const t=text('limit-ma',r,{decimals:7});assert.match(t,/0.0000235.*0.0000100.*0.0000400/);assert.match(t,/DerSimonian-Laird/);noBias(t);
 assert.doesNotMatch(t,/REML|common-effect|G-squared/);assert.ok(build('limit-ma')({...r,limit_ci_hi:NaN}).blocked);
});
test('Exact common fit respects scale, level and selected full-precision row without variance claims',()=>{
 const r={studies:[{},{}],opts:{exp:false,level:0.9},result:{mean:0.123456,ci:[-0.1,0.4],converged:{mean:0.23456,ci:[0.1,0.5]}},...unused};
 let t=text('exact-rare-events',r);assert.match(t,/log odds ratio was 0.1235 \(90% interval -0.1000 to 0.4000/);noVariance(t);noBias(t);
 t=text('exact-rare-events',r,{fullPrecision:true});assert.match(t,/full-precision/);assert.match(t,/0.2346/);assert.doesNotMatch(t,/0.001 on/);
 t=text('exact-rare-events',{...r,opts:{exp:true,level:0.99}});assert.match(t,/odds ratio was 1.131 \(99%/);
 assert.ok(build('exact-rare-events')({...r,result:{mean:NaN}}).blocked);
});
test('MCID partial rules preserve actual displayed values and omit absent calculators and advice',()=>{
 const r={n_thresholds:1,...unused},m={rows:[{method:'0.5·SD (Norman)',value:0.0000061725,display:'0.00000617'}]};
 const t=text('mcid',r,m);assert.match(t,/0.00000617/);assert.doesNotMatch(t,/SEM|Juniper|NI margin/);noBias(t);noVariance(t);
 assert.deepEqual(P.build(build('mcid')(r,m)).r.missing,['software and version']);
 assert.ok(build('mcid')(r,{rows:[]}).blocked);
});
test('Power binary pooled variance and continuous branches never borrow the unused formula',()=>{
 const r={outcome:'binary',alpha:0.05,power:0.8,d2_pct:25,single_study_total_n:250,ris_total_n:334,...unused};
 assert.match(text('powerma',r),/arcsine/);
 let t=text('powerma',{...r,binary_method:'pooled'});assert.match(t,/pooled-variance binary/);assert.doesNotMatch(t,/arcsine/);noBias(t);noVariance(t);
 t=text('powerma',{...r,outcome:'continuous',binary_method:'pooled',ris_total_n:null});assert.match(t,/standardised mean difference/);assert.doesNotMatch(t,/arcsine|pooled-variance binary|required information size was/);
 t=text('powerma',{...r,d2_pct:NaN,ris_total_n:null});assert.doesNotMatch(t,/NaN|diversity|D-squared|information size/i);
});
test('Fragility RD, reverse search and unavailable index report only completed results',()=>{
 const r={measure:'RD',studies:[{},{}],page:{est:-0.2,lo:-0.4,hi:-0.1,sig:true,FI:3,FQ:0.015},...unused};
 let t=text('fragility',r);assert.match(t,/RD.*DerSimonian-Laird/);assert.match(t,/remove statistical significance/);assert.match(t,/0.01500/);noBias(t);
 t=text('fragility',{...r,page:{...r.page,sig:false}});assert.match(t,/achieve statistical significance/);
 t=text('fragility',{...r,page:{...r.page,FI:null,FQ:null}});assert.doesNotMatch(t,/greedy search|quotient was/);assert.match(t,/not determined/);
});
test('Benford tiny tail and small sample retain precision without invented bias tests or advice',()=>{
 const r={ok:true,n:5,mad:0.12345,madClass:'Nonconformity',chi2:12.34,chi2p:1.23e-9,df:8,...unused};
 const t=text('benford-screen',r,{skipped:2});assert.match(t,/0.1235.*12.3.*1.2e-9/);assert.match(t,/too small/);assert.match(t,/2 nonnumeric/);noBias(t);noVariance(t);
 assert.deepEqual(P.build(build('benford-screen')(r)).r.missing,['software and version']);
});
test('P-curve t family does not relabel z p-uniform; absent half-curve tests are never named',()=>{
 const r={k:3,fisher_chisq:3.456,fisher_p:0.00234,flat_family:'non-central t, df=20',flat_full_z:1.234,flat_full_p:0.03,skew_half_z:NaN,skew_half_p:NaN,flat_half_z:NaN,flat_half_p:NaN,pu_est:NaN,pu_ci_lb:NaN,pu_ci_ub:NaN,...unused};
 let t=text('p-curve',r);assert.match(t,/non-central t, df=20/);assert.match(t,/3.46.*0.002/);assert.doesNotMatch(t,/Half-curve|p-uniform/);noBias(t);noVariance(t);
 t=text('p-curve',{...r,pu_est:0.2,pu_ci_lb:0.1,pu_ci_ub:0.3});assert.match(t,/p-uniform estimate and interval used the z family/);
 assert.ok(build('p-curve')({...r,fisher_p:NaN}).blocked);
});
test('Sample size names its assumptions; studies without events, unknown measures and small p-values are stated',()=>{
 const r={outcome:'binary',alpha:0.05,power:0.8,d2_pct:25,single_study_total_n:4572,ris_total_n:6096};
 assert.match(text('powerma',r,{inputs:{p0:0.12,rrr:0.2,ratio:2}}),/control event rate of 12% and a relative risk reduction of 20%, with 2 participants in the experimental group for each control/);
 assert.match(text('powerma',{...r,outcome:'continuous'},{inputs:{md:5,sdC:10,ratio:1}}),/mean difference of 5 with a standard deviation of 10, with 1 participant in/);
 const mh={k:4,measure:'OR',mh_est:0.4,mh_lo:0.2,mh_hi:0.9};
 assert.match(text('mh-peto',{...mh,k_double_zero:1}),/1 study had no events, or no non-events, in both groups/);
 assert.doesNotMatch(text('mh-peto',{...mh,k_double_zero:0}),/no non-events/);
 const missing=P.build(build('limit-ma')({k:4,limit_est:0.4,limit_ci_lo:0.2,limit_ci_hi:0.6})).r.missing;
 assert.ok(missing.some(x=>/effect measure/.test(x)));
 const t=text('p-curve',{k:3,fisher_chisq:45,fisher_p:1e-6,n_numeric_excluded:1,n_invalid:2});
 assert.match(t,/45\.00, p < 0\.001\./);assert.doesNotMatch(t,/= </);assert.match(t,/1 numeric token outside the significant range was/);assert.match(t,/2 nonnumeric tokens were/);
});
