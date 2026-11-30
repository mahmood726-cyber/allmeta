const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b1.js');
const F=require('./fixtures/parity-oracle.json');
function close(a,b) { const d=Math.abs(a-b)/Math.max(Math.abs(b),1e-300); assert.ok(d<=1e-6, `${a} vs ${b}; relative difference ${d}`); return d; }
function rows(c) {return c.y.map((est,i)=>({label:'row '+(i+1),est,se:c.se[i]}));}
function opts(c) {return {tau:c.tau,flat:c.flat,mu0:c.mu0,priorSD:c.priorSD};}

test('study-only 95% intervals match forestplot.escalc, labels are escaped',()=>{
 for(const c of F.cases) P.studyForest(rows(c)).forEach((r,i)=>[r.mean,r.lower,r.upper].forEach((v,j)=>close(v,c.forest[i][j])));
 const svg=P.forestSvg([{label:'<img src=x onerror=evil()>',est:1,se:.2}]);
 assert.ok(svg.includes('&lt;img')); assert.ok(!svg.includes('<img')); assert.ok(svg.includes('role="img"'));
});
