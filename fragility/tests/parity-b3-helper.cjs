const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('../../shared/ma-core.js');require('../parity-engine.js');require('../parity-b2.js');
const fixture=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/B3.json'),'utf8'));
function check(feature){
 const api=require('../parity-b3.js'), f=fixture();let max=0;
 // Closed-form DL metric: |app-R|/max(1,|R|) <= 1e-6.
 function near(a,b){const d=Math.abs(a-b)/Math.max(1,Math.abs(b));max=Math.max(max,d);assert.ok(d<=1e-6,`${feature}: ${a} vs ${b}`);}
 if(feature==='F54'){
   const m=f.mapping, rows=api.mapColumns(m.data,m.columns);
   assert.deepEqual(rows,f.cases[0].studies);assert.equal(api.analyze(rows,{measure:'OR'}).FI,m.FI);
   assert.notEqual(m.badResult,'accepted');assert.throws(()=>api.mapColumns(m.bad,m.columns),/row 2.*treated.*-1/);
 }else for(const c of f.cases){
   const before=JSON.stringify(c.studies),r=api.analyze(c.studies,c.options);
   assert.equal(JSON.stringify(c.studies),before);
   if(feature==='F50'||feature==='F51'){
     assert.equal(r.steps.length,c.path.length);assert.deepEqual(r.modifications,c.path);
     r.steps.forEach((s,i)=>{if(feature==='F50')near(s.est,c.est[i]);else {near(s.lo,c.ci[i][0]);near(s.hi,c.ci[i][1]);}});
   }else if(feature==='F55'){
     const points=api.trajectory(r,c.studies.map((_,i)=>`Study ${i+1}`));
     assert.equal(points.length,c.path.length*c.studies.length*2);
     for(const p of points){const val=c.trajectory[p.step-1][p.arm][p.study-1];near(p.value,val);near(p.x,40+500*p.step/Math.max(1,r.steps.length));near(p.y,220-180*val/Math.max(1,...c.studies.flatMap(s=>[s.n0,s.n1])));}
     const svg=api.svg(points);for(const p of points)assert.ok(svg.includes(`cx="${p.x}" cy="${p.y}"`));
   }else near(r.heterogeneity[{F104:'tau2',F105:'Q',F106:'I2'}[feature]],c.heterogeneity[{F104:'tau2',F105:'Q',F106:'I2'}[feature]]);
 }
 console.log(`${feature}: max relative difference=${max}; tolerance=1e-6`);
}
module.exports={check,fixture};
