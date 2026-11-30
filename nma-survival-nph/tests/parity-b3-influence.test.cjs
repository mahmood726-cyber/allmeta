const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b3.js'),ref=require('./fixtures/parity-b3-reference.json');
// Closed-form tolerance: |app - R| / max(1, |R|) <= 1e-6.
test('F052 metainf common and re-estimated DL for each study omitted',()=>{
  let max=0;
  for(const c of ref.cases){
    if(c.id==='single'){assert.throws(()=>api.influence(c.rows),/minimum.*2/i);continue;}
    const a=api.influence(c.rows);assert.equal(a.length,c.rows.length);
    assert.deepEqual(a.map(x=>x.omitted),c.rows.map(r=>r.study));
    for(const model of ['common','random'])for(const key of ['TE','seTE','lower','upper'])a.forEach((x,i)=>{
      const expected=c.influence[model][key][i];
      const delta=Math.abs(x[model][key]-expected)/Math.max(1,Math.abs(expected));max=Math.max(max,delta);
      assert.ok(delta<=1e-6,`${c.id} ${i} ${model} ${key}: ${delta}`);
    });
  }console.log('F052 max relative difference',max);
});
test('F052 omission with no estimable remaining contrast reports disconnection',()=>{
  const a=api.influence([{study:'a',TE:1,seTE:.2},{study:'b',TE:null,seTE:.1}]);
  assert.equal(a[0].common.TE,null);assert.match(a[0].status,/Disconnected.*no estimable/i);
  assert.equal(a[1].status,'Estimable');
});
