const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../../shared/ma-core.js');require('../../shared/fragility.js');require('../parity-engine.js');
test('advantage: row-level correction/exclusion ledger replays every selected FI step',()=>{
 const engine=require('../parity-b2.js');
 assert.ok(!require('./fixtures/b2-validation.json').defaultRFields.includes('audit'),'R default result has no row-decision audit');
 const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/F43.json'),'utf8'));
 const c=fixture.cases.find(c=>c.id==='extreme OR TRUE');
 const r=engine.calculate(c.studies,c.options);
 assert.equal(r.pooled.audit.length,c.studies.length);
 assert.deepEqual(r.pooled.audit.filter(a=>!a.included).map(a=>a.row),[6,7]);
 assert.equal(r.steps.length,r.FI);
 const rows=structuredClone(c.studies);
 for(let i=0;i<r.steps.length;i++) {
  const m=r.modifications[i];rows[m.study-1][m.arm==='control'?'e0':'e1']+=m.dir;
  assert.deepEqual(r.steps[i].audit,engine.pool(rows,c.options).audit);
 }
 const kept=engine.calculate(c.studies,{...c.options,drop00:false});
 assert.equal(kept.pooled.audit[5].correction,.5);
 assert.equal(kept.pooled.audit[5].included,true);
});
