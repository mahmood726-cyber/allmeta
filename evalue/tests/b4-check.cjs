const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./fixtures/b4-oracle.json');
module.exports=group=>{
 test(group+' matches EValue 4.1.4 constructor and parameter schema',()=>{
  const api=require('../parity-b4.js');
  assert.equal(fixture.version,'4.1.4');
  const cases=fixture.cases.filter(c=>c.group===group);assert.ok(cases.length);
  for(const c of cases) {
   if(c.expected.error) {assert.throws(()=>api.describe(c.spec),/row .*=/,c.id);continue;}
   const got=api.describe(c.spec);
   for(const k of ['n','d']) assert.ok(Math.abs(got[k]-c.expected[k])/Math.max(1,Math.abs(c.expected[k]))<=1e-6,c.id+' '+k);
   assert.deepEqual([...got.parameters].sort(),c.expected.parameters.map(p=>p.argument).sort(),c.id);
   assert.deepEqual(got.inputs,c.spec,c.id+' preserved assumptions');
   assert.equal(typeof got.note,'string');
  }
 });
};
