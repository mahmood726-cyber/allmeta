import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const P=require('../../../../shared/methods-panel.js');
globalThis.AlmPageKit=require('../../../../prediction-model-ma/page-kit.js');
const build=slug=>require('../../../../'+slug+'/methods-panel.js');
const text=(slug,r)=>P.build(build(slug)(r,r)).text;
for(const slug of ['heterogeneity','cumulative-subgroup','correlation-ma','quantile-ma','multiplicative-ma','bayesian-mcmc','prediction-model-ma','rate-glmm'])
 test(slug+' refuses absent results',()=>assert.ok(build(slug)(null).blocked));
test('heterogeneity names actual fallback and preserves displayed precision',()=>{
 const r={k:3,estimator:'pm',methodsDecimals:6,tau2:0.01,sum:{mu:0.001234,ciLoHKSJ:0.000456,ciHiHKSJ:0.002345,I2:20},inputNotes:['Line 4 was omitted.']};
 const t=text('heterogeneity',r);assert.match(t,/Paule-Mandel/);assert.doesNotMatch(t.split("References")[0],/DerSimonian/);assert.match(t,/0.001234/);assert.match(t,/Line 4 was omitted/);
});
test('correlation refuses FE/HK, and fixed effect does not name a tau estimator',()=>{
 assert.ok(build('correlation-ma')({applicable:false,reason:'HKSJ not applicable'}).blocked);
 const t=text('correlation-ma',{applicable:true,k:4,method:'FE',test:'z',r:0.1234,r_lo:0.01,r_hi:0.3,tau2_z:0,I2:0,excluded:['line 5']});
 assert.match(t,/common-effect/);assert.doesNotMatch(t,/random-effects|Hartung|REML/);assert.match(t,/0.123/);assert.match(t,/line 5/);
});
test('quantile k is per quantile and missing profile entries cannot invent results',()=>{
 const t=text('quantile-ma',{profile:[{q:0.25,k:3,est:0.12345,ciLo:-0.2,ciHi:0.4},{q:0.5,k:1,est:0.3,ciLo:0.1,ciHi:0.5},{q:0.75,k:0,est:null}]});
 assert.match(t,/quantile 0.25, 3 studies/);assert.match(t,/quantile 0.5, 1 study/);assert.doesNotMatch(t,/At quantile 0.75/);assert.match(t,/Missing estimate/);assert.doesNotMatch(t,/Profile flatness was tested/);
});
test('Bayesian text is gated and describes credible intervals and the actual prior',()=>{
 assert.ok(build('bayesian-mcmc')({converged:false}).blocked);
 const t=text('bayesian-mcmc',{converged:true,k:8,tau_prior:'uniform(0, scale)',tau_prior_scale:2,iter:50000,burn:5000,chains:4,seed:42,mu_mean:0.1234,mu_cri_lo:-0.1,mu_cri_hi:0.3,tau_mean:0.2});
 assert.match(t,/uniform\(0, scale\) with scale 2/);assert.match(t,/95% credible interval/);assert.doesNotMatch(t,/Wald|half-normal|DerSimonian|95% CI/);
});
test('prediction model takes effective FE interval, level, back-transformed result and omissions',()=>{
 const t=text('prediction-model-ma',{opts:{measure:'OE',scale:'log'},result:{fit:{k:2,method:'FE',test:'z',level:0.9},est:1.2345,ciLb:1.1,ciUb:1.5,used:[0],study:[{source:'O and E'}]},methodsExcluded:['B (no SE)']});
 assert.match(t,/90% CI/);assert.doesNotMatch(t,/95% CI|Hartung/);assert.match(t,/1.234/);assert.match(t,/B \(no SE\)/);assert.match(t,/O and E/);
});
test('rate likelihood, interval, units and exclusions follow the saved fit',()=>{
 const r={kind:'single',unit:1000,studies:[],fit:{converged:true,k:3,model:'IRLN',nAGQ:15,test:'t',estimate:Math.log(0.002),lower:Math.log(0.001),upper:Math.log(0.003),level:0.99}};
 const t=text('rate-glmm',r);assert.match(t,/Poisson-normal/);assert.match(t,/99% CI/);assert.match(t,/rate per 1000/);assert.match(t,/t distribution/);assert.doesNotMatch(t,/inverse-variance|Wald/);
 r.fit.quadratureCheck={flagged:true};assert.ok(build('rate-glmm')(r).blocked);
});
test('cumulative result does not claim HK or extended-panel estimators',()=>{
 const t=text('cumulative-subgroup',{view:'cumulative',k:2,mu_final:0.2,lo_final:0.1,hi_final:0.3,tau2_final:0,series:[{year:2000},{year:null}],input_warnings:['Line 4 omitted.']});
 assert.match(t,/input row order/);assert.match(t,/Wald/);assert.doesNotMatch(t,/Hartung|REML/);assert.match(t,/Line 4 omitted/);
});
