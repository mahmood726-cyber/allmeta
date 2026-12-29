import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), P=require('../../../../shared/methods-panel.js');
const build=s=>require('../../../../'+s+'/methods-panel.js');
const text=(s,r,m)=>P.build(build(s)(r,m)).text;
for(const s of ['pubbias-tests','dta-sroc','dta-glmm','hsroc','pet-peese','proportion-ma','bucher','funnel-plot'])
  test(s+' blocks before a completed run',()=>assert.ok(build(s)(null).blocked));
const noVariance=t=>assert.doesNotMatch(t,/tau-squared|between-study variance|prediction interval|I-squared|DerSimonian|Paule-Mandel|REML/i);
test('proportion FE, DL, REML and transformations echo only the completed fit',()=>{
 const r={k:4,tauEstimator:'FE',transform:'logit',poolP:0.23456,poolLo:0.12,poolHi:0.34,tau2:99,i2:80};
 let t=text('proportion-ma',r);noVariance(t);assert.match(t,/23.5%.*12.0%.*34.0%/);
 for(const [est,name] of [['DL','DerSimonian'],['REML','restricted maximum likelihood'],['ML','maximum likelihood']]){
  t=text('proportion-ma',{...r,tauEstimator:est});assert.ok(t.includes(name));assert.match(t,/99.0000/);
 }
 assert.match(text('proportion-ma',r,{boundaryCount:1}),/0.5 correction/);
 assert.doesNotMatch(text('proportion-ma',r,{boundaryCount:0}),/0.5 correction/);
 assert.match(text('proportion-ma',{...r,transform:'ft'}),/harmonic-mean/);
 assert.match(text('proportion-ma',{...r,transform:'raw'}),/clipped to \[0, 1\]/);
});
test('DTA SROC fixed/ML/MM/VC and absent Deeks: never invent a bias result or variance',()=>{
 const r={studies:[{},{},{},{}],parsed:{warnings:[]},bivar:{method:'fixed',sens:0.8234,sensCI:[0.7,0.9],spec:0.91,specCI:[0.8,0.96]},deeks:null,correction:'No continuity correction was applied.'};
 let t=text('dta-sroc',r);noVariance(t);assert.doesNotMatch(t,/Deeks|Moses/);assert.match(t,/0.823/);
 for(const [method,name] of [['ml','maximum likelihood (ML)'],['mm','method of moments'],['vc','variance components']]){
  t=text('dta-sroc',{...r,bivar:{...r.bivar,method}});assert.ok(t.includes(name));assert.doesNotMatch(t,/REML/);
 }
 assert.ok(build('dta-sroc')({...r,bivar:{...r.bivar,converged:false}}).blocked);
 assert.doesNotMatch(text('dta-sroc',{...r,deeks:{p:NaN}}),/Deeks/);
 assert.ok(build('dta-sroc')({...r,design:{error:'no variation'},metareg:null}).blocked);
 const notes=text('dta-sroc',{...r,parsed:{warnings:[],notes:['Repeated label: all rows are used.']}});
 assert.match(notes,/all rows are used/);assert.doesNotMatch(notes,/left out/);
});
test('DTA GLMM quadrature, confidence level and unavailable uncertainty',()=>{
 const fit={converged:true,covarianceUsable:true,k:6,nAGQ:9,level:0.9,sens:{estimate:0.8,lower:0.7,upper:0.9},spec:{estimate:0.9,lower:0.8,upper:0.95}};
 let t=text('dta-glmm',{fit});assert.match(t,/9 quadrature/);assert.match(t,/90% confidence/);assert.doesNotMatch(t,/Laplace|REML|DerSimonian/);
 t=text('dta-glmm',{fit:{...fit,covarianceUsable:false,sens:{estimate:0.8,lower:null},spec:{estimate:0.9,lower:null}}});assert.match(t,/interval not available/);assert.doesNotMatch(t,/Wald|90% confidence/);
 assert.ok(build('dta-glmm')({fit:{...fit,converged:false}}).blocked);
});
test('HSROC actual fallback has no bivariate ML, AUC or made-up joint variance',()=>{
 const r={k:3,mlUsed:false,fit:null,sens:0.8,spec:0.9,sensCI:[0.6,0.95],specCI:[0.7,0.99],correction:'No continuity correction was needed.'};
 let t=text('hsroc',r);assert.match(t,/DerSimonian-Laird/);assert.match(t,/80.0%.*60.0%.*95.0%/);assert.doesNotMatch(t,/maximum likelihood|Reitsma|AUC/);
 t=text('hsroc',{...r,k:5,mlUsed:true,fit:{converged:true}});assert.match(t,/maximum likelihood/);assert.doesNotMatch(t,/DerSimonian/);
 assert.ok(build('hsroc')({...r,fit:{converged:false}}).blocked);
});
test('publication bias reports only finite available tests, including absent binary and refused REML tests',()=>{
 const r={k:6,format:'te-se',egger_t:2.34567,egger_p:0.0123,begg_tau:NaN,begg_p:NaN,peters_t:null,peters_p:null,harbord_t:null,harbord_p:null,thompson_z:null,thompson_p:null};
 let t=text('pubbias-tests',r);assert.match(t,/Egger statistic 2.346, p = 0.012/);assert.match(t,/low power/);assert.doesNotMatch(t,/Begg|Peters|Harbord|Thompson|REML|Trim-and-fill/);
 t=text('pubbias-tests',{...r,format:'binary',peters_t:1.2,peters_p:0.1,harbord_t:2.1,harbord_p:0.02});assert.match(t,/Peters/);assert.match(t,/Harbord/);assert.match(t,/unreliable/);
 assert.ok(build('pubbias-tests')({...r,egger_t:NaN}).blocked);
});
test('PET-PEESE equal SEs and refused trimfill do not name uncomputed regressions',()=>{
 const r={pet_ci:[0,1],peese_ci:[0,1],conditional:null,alpha:0.1,tfEst:'Q0',tf:{refused:true}};
 const m={k:4,decimals:5,fe:{mean:0.12345,ci:[0.1,0.2]},pet:{identified:false},peese:{identified:false}};
 let t=text('pet-peese',r,m);noVariance(t);assert.doesNotMatch(t,/PET|PEESE|Trim-and-fill/);assert.match(t,/0.12345/);
 t=text('pet-peese',{...r,conditional:'PEESE',alpha:0.05,tfEst:'R0',tf:{k0:1,adjusted:{mean:0.15,ci:[0.05,0.25]}}},{...m,pet:{identified:true,b0:0.2},peese:{identified:true,b0:0.3}});
 assert.match(t,/R0 missing-study estimator/);assert.match(t,/alpha 0.05/);assert.match(t,/Conditional choice: PEESE/);noVariance(t);
});
test('Bucher raw/log, imported/manual, precision and no fictitious heterogeneity',()=>{
 const r={A:'A',B:'B',commonComparator:'C',scale:'raw',d_indirect_AB:0.0000002,lo_AB:0.0000001,hi_AB:0.0000003,p_AB:0.012,n_studies:null};
 let t=text('bucher',r);assert.match(t,/2.000e-7/);assert.match(t,/supplied/);noVariance(t);
 t=text('bucher',{...r,scale:'log',n_studies:8});assert.match(t,/exponentiated/);assert.match(t,/Imported direct contrasts/);noVariance(t);
});
test('funnel FE and missing or undefined bias test never imply a tau estimator',()=>{
 const r={mu:0.23456,lo:0.1,hi:0.4};
 for(const egg of [null,{p:NaN,tAlpha:NaN}]){const t=text('funnel-plot',r,{k:3,egg});noVariance(t);assert.doesNotMatch(t,/Egger/);assert.match(t,/0.235/);}
 const t=text('funnel-plot',r,{k:5,egg:{alpha:0.1234,tAlpha:2.345,p:0.00001}});assert.match(t,/0.123/);assert.match(t,/t = 2.35/);assert.match(t,/p <0.001/);noVariance(t);
});

test('non-finite displayed estimates cannot become reporting text',()=>{
 assert.ok(build('proportion-ma')({poolP:NaN,poolLo:0,poolHi:1,tauEstimator:'FE'}).blocked);
 assert.ok(build('bucher')({d_indirect_AB:Infinity,lo_AB:0,hi_AB:1,p_AB:0.1}).blocked);
 assert.ok(build('hsroc')({sens:NaN,spec:0.9,sensCI:[0,1],specCI:[0,1]}).blocked);
 assert.ok(build('dta-sroc')({bivar:{sens:0.8,spec:0.9,sensCI:[0,Infinity],specCI:[0,1]}}).blocked);
 assert.ok(build('dta-glmm')({fit:{converged:true,sens:{estimate:NaN},spec:{estimate:0.9}}}).blocked);
 assert.ok(build('pet-peese')({}, {fe:{mean:NaN,ci:[0,1]}}).blocked);
});
