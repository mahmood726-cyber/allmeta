const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
require('../../shared/ma-core.js'); require('../../shared/fragility.js');
function check(feature) {
  const engine=require('../parity-engine.js');
  const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures',feature+'.json'),'utf8'));
  // Coordinator metric: |app-R| / max(1,|R|); 1e-6 closed form, 1e-4 iterative EB/PM.
  const tolerance=['F32','F33'].includes(feature)?1e-4:1e-6;
  let max=0;
  for(const c of fixture.cases) {
    const before=JSON.stringify(c.studies), r=engine.calculate(c.studies,c.options);
    for(const key of ['est','lo','hi','tau2']) {
      const delta=Math.abs(r.pooled[key]-c.pooled[key])/Math.max(1,Math.abs(c.pooled[key]));
      max=Math.max(max,delta); assert.ok(delta<=tolerance,`${c.id} ${key}: ${delta}`);
    }
    assert.equal(r.FI,c.FI,`${c.id} FI`);
    if(c.FQ!==null) assert.ok(Math.abs(r.FQ-c.FQ)<=tolerance,`${c.id} FQ`);
    assert.equal(JSON.stringify(c.studies),before,'does not mutate source rows');
    if(r.FI!==null) {
      assert.equal(r.modifications.length,c.path.length,`${c.id} full path length`);
      assert.deepEqual(r.modifications,c.path,`${c.id} exact R modification path`);
      // Every reported step must replay to a valid fit; the final step alone crosses null.
      const rows=structuredClone(c.studies), nv=c.options.measure==='RD'?c.options.nullValue:Math.log(c.options.nullValue);
      for(let i=0;i<r.modifications.length;i++) {
        const m=r.modifications[i]; rows[m.study-1][m.arm==='control'?'e0':'e1']+=m.dir;
        const p=engine.pool(rows,c.options);
        assert.equal(p.lo<=nv&&p.hi>=nv,i===r.modifications.length-1,`${c.id} step ${i+1}`);
      }
    }
  }
  console.log(`${feature}: ${fixture.cases.length} R cases; max relative difference=${max}; tolerance=${tolerance}`);
}
module.exports={check};
