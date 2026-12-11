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
test('subset retains source ordering and matches R subset fit',()=>{
 const indices=R.subset.indices;const out=P.subset(R.rows,indices.join(','));
 assert.deepEqual(out,R.rows.filter((_,i)=>indices.includes(i+1)));
 const f=G.fitModel('UM.FS',out);near(f.theta,R.subset.fit.theta,1e-4);near(f.se_theta,R.subset.fit.se,1e-4);
 assert.throws(()=>P.subset(R.rows,'0'),/0/);assert.throws(()=>P.subset(R.rows,'99'),/99/);
 assert.deepEqual(P.subset(R.rows,''),R.rows);assert.equal(R.rows.length,8);
});
