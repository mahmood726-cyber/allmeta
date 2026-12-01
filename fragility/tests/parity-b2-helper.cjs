const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('../../shared/ma-core.js');require('../../shared/fragility.js');require('../parity-engine.js');
function check(feature) {
 const engine=require('../parity-b2.js');
 const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures',feature+'.json'),'utf8'));
 // Coordinator metric |app-R|/max(1,|R|) <= 1e-6 for these closed-form DL fits.
 let max=0;
 for(const c of fixture.cases) {
  if(c.error) {assert.throws(()=>engine.calculate(c.studies,c.options),/row|test|add|to|tau2|fit|drop00/);continue;}
  const original=JSON.stringify(c.studies),r=engine.calculate(c.studies,c.options);
  for(const key of ['est','lo','hi','tau2','pval']) {
   const d=Math.abs(r.pooled[key]-c.pooled[key])/Math.max(1,Math.abs(c.pooled[key]));max=Math.max(max,d);
   assert.ok(d<=1e-6,`${c.id} ${key}: ${r.pooled[key]} vs ${c.pooled[key]} (${d})`);
  }
  assert.equal(r.FI,c.FI,`${c.id} FI`);
  if(c.FQ!==null)assert.ok(Math.abs(r.FQ-c.FQ)<=1e-6,`${c.id} FQ`);
  assert.deepEqual(r.modifications,c.path,`${c.id} path`);
  assert.equal(JSON.stringify(c.studies),original,'input immutable');
  const rows=structuredClone(c.studies);
  for(let i=0;i<r.modifications.length;i++) {
   const m=r.modifications[i];rows[m.study-1][m.arm==='control'?'e0':'e1']+=m.dir;
   const p=engine.pool(rows,c.options);
   assert.equal(p.lo<=0&&p.hi>=0,i===r.modifications.length-1,`${c.id} step ${i+1}`);
  }
 }
 console.log(`${feature}: ${fixture.cases.length} cases; max relative difference=${max}; tolerance=1e-6`);
}
module.exports={check};
