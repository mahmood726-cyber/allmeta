const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
require('../../shared/ma-core.js'); require('../../shared/fragility.js');
const engine=require('../parity-engine.js');
const cases=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/parity-validation.json'),'utf8'));
test('R boundary refusals name the option or source row/value; accepted fractional counts are rounded',()=>{
  for(const c of cases) {
    if(c.error) assert.throws(()=>engine.calculate(c.studies,c.options),e=>{
      assert.match(e.message,c.field?/row 2/:c.id.startsWith('alpha')?/alpha/:/nullValue/);
      if(c.field) assert.ok(e.message.includes(String(c.value))); return true;
    },c.id);
    else {
      const r=engine.calculate(c.studies,c.options);
      for(const key of ['est','lo','hi']) assert.ok(Math.abs(r.pooled[key]-c.accepted[key])/Math.max(1,Math.abs(c.accepted[key]))<=1e-6, c.id+' '+key);
      if(c.tiny) assert.equal(r.FI,c.accepted.FI,c.id);
      const prepared=engine.prepare(c.studies).rows;
      for(let i=0;i<prepared.length;i++)for(const key of ['e1','n1','e0','n0'])assert.equal(prepared[i][key],c.accepted.data[i][key],c.id+' rounding');
    }
  }
});
test('ADVANTAGE: invalid event counts identify the exact row and observed events/total',()=>{
  const r=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/parity-advantage.json'),'utf8'));
  assert.doesNotMatch(r.fragility,/row 2/i); assert.doesNotMatch(r.metafor,/row 2/i);
  assert.equal(r.meta.accepted,true,'meta default drops invalid study instead of refusing');
  const c=cases.find(c=>c.id==='row-two-events');
  assert.throws(()=>engine.calculate(c.studies,{}),/row 2, e1\/n1: 31\/30/);
});
