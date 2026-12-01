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
test('t inference uses k-1 df and unchanged SE, not HKSJ',()=>{
 for(const r of R.intervals.filter(r=>r.test==='t')){
 const x=P.tTest(oracleFit,r.level);near(x.statistic,r.fit.z);near(x.p,r.fit.p);near(x.lo,r.fit.lo);near(x.hi,r.fit.hi);assert.equal(x.df,7);near(x.se,R.fit.se);
 const y=P.tTest(fit(),r.level);near(y.lo,r.fit.lo,1e-4);near(y.hi,r.fit.hi,1e-4);}
 assert.throws(()=>P.tTest({...oracleFit,k:1},95),/degrees/);
});
