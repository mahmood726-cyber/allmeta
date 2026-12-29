import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), ref=require('./rare-events-multiple-maxima.json');
const E=require('../../../../shared/rare-events-glmm.js'),U=require('../../../../rare-events-glmm/umrs.js');
const near=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol*Math.max(1,Math.abs(b)),`${a} != ${b}`);
test('R independent FE deviance agrees with lme4 and beats its other maximum',()=>{
 near(ref.fs.deviance,ref.fs.lme4_deviance,1e-10);assert.ok(ref.fs.local_deviance>ref.fs.deviance+1);
 near(E.objective('UM.FS',ref.rows,ref.fs.params),ref.fs.deviance,1e-8);
 near(E.objective('UM.FS',ref.rows,ref.fs.local_params),ref.fs.local_deviance,1e-8);
});
for(const model of ['UM.FS','UM.RS']) for(const reverse of [false,true]) test(`${model} selects better maximum; reverse=${reverse}`,()=>{
 const r=E.fitModel(model,reverse?ref.rows.slice().reverse():ref.rows),f=model==='UM.FS'?ref.fs:ref.rs;
 assert.ok(r.ok);near(r.theta,f.theta);near(r.se_theta,f.se);near(r.deviance,f.deviance,1e-8);
 assert.ok(r.tau2<1e-8);assert.equal(r.multiple_maxima,true);assert.ok(r.candidate_deviances.length>=3);
 assert.ok(r.candidate_deviances.every(d=>r.deviance<=d+1e-7));
});
test('UM.RS panel explicitly retains FE candidate and reports competing maxima',()=>{
 const r=U.fit(ref.rows);near(r.beta,ref.rs.theta);near(r.beta,ref.rma['UM.RS'].beta,1e-5);
 assert.equal(r.multiple_maxima,true);assert.ok(r.candidate_deviances.length>=4);assert.ok(-2*r.ll<=-2*r.ll_FE+1e-7);
});

// Rows: events and patients, treatment then control. The reference is a trapezoid integral on a 0.01 grid of the study
// log odds ratio with 15 starts: one maximum in the first three sets, two in the last.
const cmel=[
 {rows:[[0,181,0,181],[2,115,3,115],[7,105,0,105],[26,138,1,138],[0,197,0,197],[3,125,0,125],[0,24,0,24]],theta:2.87,dev:11.4423,two:false},
 {rows:[[10,124,2,124],[0,49,4,49],[0,93,1,93]],theta:-2.21,dev:8.5769,two:false},
 {rows:[[3,146,0,146],[2,182,4,182],[0,158,0,158],[0,64,0,64],[4,145,0,145],[1,167,0,167],[0,23,0,23],[3,112,0,112]],theta:4.07,dev:8.8910,two:false},
 {rows:[[3,151,0,151],[7,141,0,141],[27,120,1,120],[2,113,0,113],[0,186,1,186]],theta:3.14,dev:9.5212,two:true},
];
cmel.forEach((c,i)=>test(`CM.EL set ${i+1}: right maximum, and "two maxima" only when there are two`,()=>{
 const r=E.fitModel('CM.EL',c.rows.map(([events_T,n_T,events_C,n_C])=>({events_T,n_T,events_C,n_C})));
 assert.ok(r.ok);assert.equal(r.multiple_maxima,c.two);
 assert.ok(Math.abs(r.theta-c.theta)<0.02,`theta ${r.theta}`);assert.ok(Math.abs(2*r.deviance-c.dev)<1e-3,`deviance ${2*r.deviance}`);
}));
