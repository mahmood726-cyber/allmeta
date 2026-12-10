const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b3.js'),ref=require('./fixtures/parity-b3-reference.json');
// Closed-form tolerance: |app - R| / max(1, |R|) <= 1e-6.
test('F050 metacum explicit ordering, common and re-estimated DL at every prefix',()=>{
  let max=0;
  for(const c of ref.cases){
    if(c.id==='single'){assert.throws(()=>api.cumulative(c.rows),/minimum.*2/i);continue;}
    const a=api.cumulative(c.rows);assert.equal(a.length,c.rows.length);
    assert.deepEqual(a.map(x=>x.added),[...c.rows].sort((a,b)=>a.order-b.order).map(r=>r.study));
    for(const model of ['common','random'])for(const key of ['TE','seTE','lower','upper'])a.forEach((x,i)=>{
      const expected=c.cumulative[model][key][i];
      if(expected===null){assert.equal(x[model][key],null);return;}
      const delta=Math.abs(x[model][key]-expected)/Math.max(1,Math.abs(expected));max=Math.max(max,delta);
      assert.ok(delta<=1e-6,`${c.id} ${i} ${model} ${key}: ${delta}`);
    });
  }console.log('F050 max relative difference',max);
});
test('F050 requires explicit order; ties preserve input order; never infers study dates',()=>{
  const rows=ref.cases[0].rows.map(r=>({...r}));delete rows[1].order;
  assert.throws(()=>api.cumulative(rows),/Row 2.*order.*undefined/);
  rows.forEach(r=>r.order=1);assert.deepEqual(api.cumulative(rows).map(r=>r.added),rows.map(r=>r.study));
});
