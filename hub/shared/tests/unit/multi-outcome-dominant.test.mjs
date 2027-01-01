import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), ref=require('./multi-outcome-dominant.json');
const M=require('../../../../shared/multi-outcome-ma.js');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6*Math.max(1,Math.abs(b)),`${a} != ${b}`);
for(const reversed of [false,true]) for(const scales of [[1,1],[.001,100]]) test(`two-study REML: reversed=${reversed}, scales=${scales}`,()=>{
 let rows=[{y:[0,-1e-10],V:[[1e-20,0],[0,4e-20]]},{y:[10,-5],V:[[1,0],[0,4]]}];
 rows=rows.map(s=>({y:s.y.map((x,i)=>x*scales[i]),V:s.V.map((r,i)=>r.map((x,j)=>x*scales[i]*scales[j]))}));
 if(reversed)rows.reverse(); const r=M.fitBivariate(rows);assert.ok(r.ok);
 for(let i=0;i<2;i++){near(r.mu[i]/scales[i],ref.mu[i]);near(r.se[i]/scales[i],ref.se[i]);for(let j=0;j<2;j++){near(r.cov[i][j]/scales[i]/scales[j],ref.cov[i][j]);near(r.Sigma_RE[i][j]/scales[i]/scales[j],ref.Sigma[i][j]);}}
 assert.equal(r.rho_between,-1);assert.ok(Number.isFinite(r.neg2LogLikR));
});
