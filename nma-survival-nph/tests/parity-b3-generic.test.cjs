const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b3.js'),ref=require('./fixtures/parity-b3-reference.json');
// Closed-form tolerance: |app - R| / max(1, |R|) <= 1e-6.
test('F051 metagen common and DL normal intervals, exclusions and metadata',()=>{
  let max=0;
  for(const c of ref.cases){
    const before=JSON.stringify(c.rows),a=api.generic(c.rows);
    for(const model of ['common','random'])for(const key of ['TE','seTE','lower','upper']){
      const delta=Math.abs(a[model][key]-c[model][key])/Math.max(1,Math.abs(c[model][key]));
      max=Math.max(max,delta);assert.ok(delta<=1e-6,`${c.id} ${model} ${key}: ${delta}`);
    }
    if(c.tau2===null)assert.equal(a.tau2,null);else assert.ok(Math.abs(a.tau2-c.tau2)/Math.max(1,Math.abs(c.tau2))<=1e-6);
    assert.equal(JSON.stringify(a.rows),before);assert.equal(JSON.stringify(c.rows),before);
    if(['zero-se','missing'].includes(c.id))assert.match(a.warnings.join(' '),/Row 2.*excluded/);
  }
  console.log('F051 max relative difference',max);
});
test('F051 negative SE refuses row/value, missing and zero accepted as excluded by R',()=>{
  assert.equal(ref.invalid[0].accepted,false);
  assert.throws(()=>api.generic([{study:'a',TE:1,seTE:-.1}]),/Row 1.*seTE.*-0.1/);
  assert.equal(api.generic([{study:'a',TE:null,seTE:0}]).common.TE,null);
  assert.throws(()=>api.parse('[{"study":"a","TE":"bad","seTE":0.2}]'),/Row 1.*TE.*bad/);
  assert.throws(()=>api.generic([{study:'a',TE:1,seTE:.1,scale:'HR'}]),/Row 1.*scale.*HR/);
});
