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
