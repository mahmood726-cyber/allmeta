const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b1.js');
const F=require('./fixtures/parity-oracle.json');
function close(a,b) { const d=Math.abs(a-b)/Math.max(Math.abs(b),1e-300); assert.ok(d<=1e-6, `${a} vs ${b}; relative difference ${d}`); return d; }
function rows(c) {return c.y.map((est,i)=>({label:'row '+(i+1),est,se:c.se[i]}));}
function opts(c) {return {tau:c.tau,flat:c.flat,mu0:c.mu0,priorSD:c.priorSD};}

test('selectable central levels use R conditional moments and qnorm, not marginal post.interval',()=>{
 for(const c of F.cases) c.levels.forEach((l,i)=>P.interval(P.posterior(rows(c),opts(c)),l).forEach((v,j)=>close(v,c.intervals[i][j])));
 assert.throws(()=>P.interval({mean:0,sd:1},1.1),/level/);
 assert.deepEqual(P.interval({mean:2,sd:1},0),[2,2]);
 assert.deepEqual(P.interval({mean:2,sd:1},1),[-Infinity,Infinity]);
});
