const {test}=require('node:test'), assert=require('node:assert/strict');
const fixtures=require('./fixtures/parity-reference.json'), core=require('../parity-b1.js');
test('F026 P-scores match netrank in both directions under common effect and DL',()=>{
  let maxRelative=0;
  for(const c of fixtures.cases.filter(c=>c.count===1)) for(const r of c.rank) for(const model of ['common','random']) {
    const result=core.ranking(c.rows,model,r.direction);
    c.labels.forEach((t,i)=>{
      const a=result.scores[result.labels.indexOf(t)], b=r[model][i], error=Math.abs(a-b)/Math.max(Math.abs(b),1e-12);
      maxRelative=Math.max(maxRelative,error);
      assert.ok(error<=1e-6,`${c.id}/${model}/${r.direction}/${t}: ${a} vs ${b}`);
    });
  }
  console.log('max relative difference',maxRelative);
});
test('ranking requires an explicit valid direction and model',()=>{
  assert.throws(()=>core.ranking(fixtures.cases[0].rows,'common',''),/direction/);
  assert.throws(()=>core.ranking(fixtures.cases[0].rows,'REML','desirable'),/model.*REML/);
});
