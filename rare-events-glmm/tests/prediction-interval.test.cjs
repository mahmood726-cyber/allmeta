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
test('intercept-only PI matches predict.rma normal and t conventions',()=>{
 for(const r of R.intervals){const x=P.prediction(oracleFit,r.level,r.test);near(x.lo,r.pi[0]);near(x.hi,r.pi[1]);
 const y=P.prediction(fit(),r.level,r.test);near(y.lo,r.pi[0],1e-4);near(y.hi,r.pi[1],1e-4);}
 assert.throws(()=>P.prediction({...oracleFit,tau2:-1},95,'z'),/variance/);
 const h=R.heterogeneous;assert.ok(h.fit.tau2>0);
 const x=P.prediction({ok:true,theta:h.fit.theta,se_theta:h.fit.se,k:h.fit.k,tau2:h.fit.tau2},95,'z');
 near(x.lo,h.pi[0]);near(x.hi,h.pi[1]);
});
// Reviewer requirement (lane p30take, 1 Dec): the DISPLAYED prediction interval always uses t(k-1) (Cochrane Handbook),
// whatever the coefficient inference. With the normal quantile a PI equals the CI whenever tau2 = 0, which adds nothing.
// P.prediction(f, level, 'z') above stays the metafor-default parity check; this test is about what the panel shows.
test('displayed PI uses t(k-1) even with normal-only inference, so it is wider than the normal CI when tau2 = 0',()=>{
 const f={...oracleFit,tau2:0};
 const out={};P.outputs.forEach(fn=>Object.assign(out,fn(f,R.rows,{level:95,inference:'z',prediction:'yes'})));
 assert.equal(out.prediction.distribution,'t (k-1 df)');
 assert.ok(out.prediction.lo<out.confidence.lo && out.prediction.hi>out.confidence.hi,'PI must not equal the normal CI');
 near(out.prediction.lo,P.prediction(f,95,'t').lo);
});
