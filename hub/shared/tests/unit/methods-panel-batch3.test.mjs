import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), P=require('../../../../shared/methods-panel.js');
const build=s=>require('../../../../'+s+'/methods-panel.js');
const text=(s,r,m)=>P.build(build(s)(r,m)).text;
const pages=['rmst-ma','bayesian-ma','beta-binomial-ma','prediction-interval-ma','missing-outcome-ma','crossed-ma','rve-meta','multilevel-ma'];
for(const s of pages) test(s+' refuses absent completed state',()=>assert.ok(build(s)(null).blocked));
const noVariance=t=>assert.doesNotMatch(t,/tau-squared|between-study variance|prediction interval|I-squared|DerSimonian|Paule-Mandel|REML/i);
// Explicit reporting fixtures, not clinical data. Deliberately unrelated bias fields must never name a test.
const absentBias={pubBias:{test:'egger'},egger:{p:NaN},deeks:null};
test('RMST FE omits all inapplicable variance figures; DL and PM use saved estimator',()=>{
 const r={k:4,method:'FE',mu:0.23456,ciLo:0.12345,ciHi:0.34567,tau2:99,I2:80,...absentBias};
 const t=text('rmst-ma',r);noVariance(t);assert.match(t,/0.235.*0.123.*0.346/);assert.doesNotMatch(t,/Egger|Deeks/);
 for(const [method,label] of [['DL','DerSimonian-Laird'],['PM','Paule-Mandel']])assert.ok(text('rmst-ma',{...r,method}).includes(label));
 assert.match(text('rmst-ma',r,{rejected:[{line:3,reason:'invalid SE'}]}),/line 3: invalid SE/);
 assert.ok(build('rmst-ma')({...r,mu:NaN}).blocked);
});
test('Text to paste never carries the page\'s advice to its user',()=>{
 const r={k:4,method:'FE',mu:0.2,ciLo:0.1,ciHi:0.3};
 assert.match(text('rmst-ma',r,{horizon:{status:'none',text:'No horizon column. To check it, add a header row'}}),/horizon of the trials was not recorded/);
 assert.doesNotMatch(text('rmst-ma',r,{horizon:{status:'none',text:'No horizon column. To check it, add a header row'}}),/add a header|the page cannot/i);
 const t=text('rmst-ma',r,{horizon:{status:'differ',text:'Horizons differ: 12 (A), 24 (B). RMST differences at different horizons are not on the same scale; restrict to one horizon before pooling. The pooled numbers do not change with the horizon column.'}});
 assert.match(t,/Horizons differ: 12 \(A\), 24 \(B\).*not on the same scale\./);assert.doesNotMatch(t,/restrict to one|horizon column/);
 const c={term:'Intercept',estimate:0.2,se:0.1,ci_lo:0.1,ci_hi:0.4},v={inputs:{working_model:'HIER'},model:{k_effects:12,m_clusters:6},coefficients:[c],fit:{},warnings:['No header row: add the header row cluster, yi, se.']};
 assert.doesNotMatch(text('rve-meta',v,{notes:['df < 4 for Intercept: inference may be unreliable (Tipton 2015).']}),/header row/);
 assert.match(text('rve-meta',v,{notes:['df < 4 for Intercept: inference may be unreliable (Tipton 2015).']}),/df < 4/);
});
test('Bayesian fixed/manual/one-study PM report only the actual variance strategy and prior',()=>{
 const r={k:4,mu:0.12345,lo:0.01,hi:0.23,...absentBias},m={mu0:0,tau0:2,tauMethod:'0',page:{tau2:0.25}};
 const t=text('bayesian-ma',r,m);noVariance(t);assert.match(t,/0.123.*0.010.*0.230/);assert.doesNotMatch(t,/Egger|Deeks|Wald/);
 assert.match(text('bayesian-ma',r,{...m,tauMethod:'manual'}),/supplied between-study variance/);
 assert.match(text('bayesian-ma',r,{...m,tauMethod:'PM'}),/Paule-Mandel/);
 assert.doesNotMatch(text('bayesian-ma',{...r,k:1},{...m,tauMethod:'PM'}),/Paule-Mandel/);
});
test('Beta-binomial boundary/open profile never claims tau, Wald or an absent bias test',()=>{
 const r={ok:true,k:6,OR:0.5,double_zero:3,boundary:true,profile:{OR_lo:0,OR_hi:Infinity,lo_open:true,hi_open:true},...absentBias};
 const t=text('beta-binomial-ma',r);noVariance(t);assert.match(t,/0.500.*0 to ∞/);assert.match(t,/0 \(boundary\)/);assert.doesNotMatch(t,/Wald|Egger|Deeks/);
 assert.doesNotMatch(text('beta-binomial-ma',{...r,boundary:false}),/pooled binomial model/);
 assert.ok(build('beta-binomial-ma')({...r,ok:false}).blocked);
});
test('Prediction intervals use selected HTS/HK/PL/BC/KR rows and omit unavailable predictions',()=>{
 const s={K:5,muhat:0.23456,lci:0.1,uci:0.4,tau2h:0.02,lpi:-0.2,upi:0.6,nuc:4,nup:3};
 const r={opts:{method:'HTS',level:0.9},results:{HTS:s,HK:s,PL:s,BC:s,KR:{...s,lpi:NaN,upi:NaN}},...absentBias};
 let t=text('prediction-interval-ma',r);assert.match(t,/DerSimonian-Laird/);assert.match(t,/0.2346.*90% CI 0.1000 to 0.4000/);assert.doesNotMatch(t,/Egger|Deeks/);
 t=text('prediction-interval-ma',{...r,opts:{...r.opts,method:'HK'}});assert.match(t,/floored at one/);assert.match(t,/REML/);assert.doesNotMatch(t,/DerSimonian/);
 for(const method of ['PL','BC']){t=text('prediction-interval-ma',{...r,opts:{...r.opts,method}});assert.match(t,/profile likelihood/);assert.doesNotMatch(t,/prediction interval|REML|t distribution/);}
 t=text('prediction-interval-ma',{...r,opts:{...r.opts,method:'KR'}});assert.doesNotMatch(t,/prediction interval/);
 assert.ok(build('prediction-interval-ma')({...r,results:{}}).blocked);
});
test('Prediction bootstrap describes its actual sampler, point estimator and failed draws',()=>{
 const s={K:5,muhat:0.2,lci:0.2,uci:0.2,tau2h:0,lpi:-0.2,upi:0.6,notes:{nNA:2,nInf:3}};
 const r={opts:{method:'boot',level:0.95,B:1000,seed:42,sampling:'exact'},results:{boot:s}};
 const t=text('prediction-interval-ma',r);
 assert.match(t,/DerSimonian-Laird/);assert.match(t,/1000 draws, seed 42.*exact inversion/);
 assert.match(t,/2 variance draws.*left out/);assert.match(t,/3 variance draws.*infinite/);assert.match(t,/zero width/);
 assert.doesNotMatch(t,/REML|Paule-Mandel|table of 400|t distribution/);
});
test('Missing outcomes common-only never attributes the selected random estimator or HK to common fit',()=>{
 const c={te:0.2,lower:0.1,upper:0.3}, main={k:1,common:c,methodLabel:'Missing = no event',corrected:[],notEstimable:[]};
 const r={opts:{sm:'RD',level:0.9,method:'0',tau2Method:'DL',hk:true},main,...absentBias};
 const t=text('missing-outcome-ma',r);noVariance(t);assert.doesNotMatch(t,/Hartung|Egger|Deeks|DL/);assert.match(t,/0.2000.*90% CI 0.1000 to 0.3000/);
 assert.match(text('missing-outcome-ma',{...r,main:{...main,k:3,I2:0.12,random:{...c,tau2:0.02}}}),/DL.*unfloored Hartung-Knapp/);
 assert.ok(build('missing-outcome-ma')({...r,main:{...main,common:{...c,te:NaN}}}).blocked);
});
test('Crossed ML/t/known correlations and unreliable fits do not borrow unrelated methods',()=>{
 const fit={converged:true,k:8,p:1,method:'ML',test:'t',ddf:7,level:0.9,terms:[{knownCorrelation:true}],beta:[0.23456],lower:[0.1],upper:[0.4],names:['intercept']};
 const r={fit,...absentBias},t=text('crossed-ma',r);assert.match(t,/maximum likelihood \(ML\)/);assert.match(t,/t distribution with 7/);assert.match(t,/known correlation/);assert.match(t,/0.2346.*90% CI/);assert.doesNotMatch(t,/REML|Wald|Egger|Deeks/);
 for(const change of [{converged:false},{unidentified:{fixedAffected:true}},{beta:[NaN]}])assert.ok(build('crossed-ma')({fit:{...fit,...change}}).blocked);
});
test('RVE HIER and CORR retain actual working model; tiny coefficients use page precision',()=>{
 const c={term:'Intercept',estimate:0.23456,se:0.1,ci_lo:0.1,ci_hi:0.4},r={inputs:{working_model:'HIER',centred:true},model:{k_effects:12,m_clusters:6},coefficients:[c],fit:{},warnings:[],...absentBias};
 let t=text('rve-meta',r);assert.match(t,/HIER.*CR2.*Satterthwaite/);assert.match(t,/0.235.*0.100.*0.400/);assert.doesNotMatch(t,/CORR|working correlation|REML|Egger|Deeks/);
 t=text('rve-meta',{...r,inputs:{working_model:'CORR',rho:0.4}});assert.match(t,/working correlation was 0.4/);
 t=text('rve-meta',{...r,coefficients:[{...c,se:0.00001,estimate:0.000023456}]});assert.match(t,/2.346e-5/);
 assert.ok(build('rve-meta')({...r,fit:{leverage_one:[{}]}}).blocked);
});
test('Multilevel one-cluster/unidentified split do not turn MoM variance into REML results',()=>{
 const r={k:8,J:4,mu:0.234567,ci_lb_z:0.1,ci_ub_z:0.4,variance_split_identified:false,tau2_study:999,...absentBias};
 let t=text('multilevel-ma',r,{decimals:5});assert.match(t,/0.23457.*0.10000.*0.40000/);assert.match(t,/Only the total variance was identified/);assert.doesNotMatch(t,/999|method.of.moments|Egger|Deeks/);
 t=text('multilevel-ma',{...r,J:1,sigma2_between_fixed:true});assert.match(t,/between-study component was fixed at zero/);assert.doesNotMatch(t,/Only the total/);
 assert.ok(build('multilevel-ma')({...r,mu:Infinity}).blocked);
});
