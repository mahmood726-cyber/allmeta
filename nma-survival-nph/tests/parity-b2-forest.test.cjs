const {test}=require('node:test'),assert=require('node:assert/strict');
const fixtures=require('./fixtures/parity-b2-reference.json');
test('F039 forest.meta interval effect/SE and CI; |app-R|/max(1,|R|) <= 1e-6',()=>{
  const core=require('../parity-b2.js');let max=0;
  for(const c of fixtures.cases.filter(c=>c.connected))for(const m of c.models){
    const a=core.league(c.rows,m.model),effects=Object.fromEntries(a.labels.slice(1).map((t,i)=>[t,{logHR:a.TE[i+1][0],se:a.seTE[i+1][0]}]));
    const f=core.forest(effects);
    assert.equal(f.length,m.forest.length);
    for(const row of m.forest){const actual=f.find(x=>x.label===row.label);for(const k of ['TE','seTE','lower','upper']){
      const error=Math.abs(actual[k]-row[k])/Math.max(1,Math.abs(row[k]));max=Math.max(max,error);assert.ok(error<=1e-6,`${c.id}/${m.model}/${k}`);
    }}
  }
  console.log('max relative difference',max);
});
test('forest refuses non-finite effects or confidence bounds with named row/value',()=>{
  const core=require('../parity-b2.js');
  assert.throws(()=>core.forest({A:{logHR:NaN,se:1}}),/Row 1.*A.*NaN/);
  assert.throws(()=>core.forest({A:{logHR:0,se:-1}}),/Row 1.*A.*-1/);
  assert.throws(()=>core.forest({A:{logHR:1e308,se:1e308}}),/Row 1.*A.*range/);
});
