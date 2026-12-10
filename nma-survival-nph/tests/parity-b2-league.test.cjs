const {test}=require('node:test'),assert=require('node:assert/strict');
const fixtures=require('./fixtures/parity-b2-reference.json');
test('F018 netleague all pairs common/DL; |app-R|/max(1,|R|) <= 1e-6',()=>{
  const core=require('../parity-b2.js');let max=0;
  for(const c of fixtures.cases.filter(c=>c.connected))for(const m of c.models){
    const a=core.league(c.rows,m.model);assert.deepEqual(a.labels,c.labels);
    for(const k of ['TE','seTE','lower','upper'])for(let i=0;i<c.labels.length;i++)for(let j=0;j<c.labels.length;j++){
      if(i===j)continue;const expected=m.matrices[k][i][j],actual=a[k][i][j];
      const error=Math.abs(actual-expected)/Math.max(1,Math.abs(expected));max=Math.max(max,error);
      assert.ok(error<=1e-6,`${c.id}/${m.model}/${k}/${i}/${j}: ${actual} vs ${expected}`);
    }
  }
  console.log('max relative difference',max);
});
test('league refuses disconnected inputs and unsupported models explicitly',()=>{
  const core=require('../parity-b2.js');
  assert.throws(()=>core.league(fixtures.cases.find(c=>!c.connected).rows,'common'),/Disconnected/);
  assert.throws(()=>core.league(fixtures.cases[0].rows,'REML'),/REML/);
});
