'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('./fixtures/parity-oracle.json');
const P=require('../parity-b1.js');
const G=require('../../shared/rare-events-glmm.js');
// Metric: abs(app-R)/max(1,abs(R)); 1e-6 closed form, 1e-4 iterative fits.
let maxDifference=0;
function near(a,b,tol=1e-6){const d=Math.abs(a-b)/Math.max(1,Math.abs(b));maxDifference=Math.max(maxDifference,d);assert.ok(Number.isFinite(a)&&d<=tol,`${a} vs ${b}: ${d} > ${tol}`);}
process.on('exit',()=>console.log('max relative difference:',maxDifference));
const fit=()=>G.fitModel('UM.FS',R.rows);
const oracleFit={ok:true,theta:R.fit.theta,se_theta:R.fit.se,k:R.fit.k,tau2:R.fit.tau2};
test('study log OR and variance match rma.glmm yi vi (only0 +0.5)',()=>{
 const copy=JSON.stringify(R.rows),x=P.studyEffects(R.rows);assert.equal(x.length,R.yi.length);
 x.forEach((r,i)=>{near(r.yi,R.yi[i]);near(r.vi,R.vi[i]);});assert.equal(JSON.stringify(R.rows),copy);
});
