const {test}=require('node:test'), assert=require('node:assert/strict');
const {csv,rows,cases,fit}=require('./parity-helper.cjs');
const P=require('../parity-b1.js');require('../parity-loo.js');require('../parity-cumulative.js');
for(const name of cases) test('ordered cumulative vs metafor::cumul: '+name,()=>{
  const d=rows(name), order=d.map(s=>s.row).reverse(), original=JSON.stringify(d), out=P.cumulative(d,order), ref=csv(name+'-cumulative');
  assert.equal(out.length,d.length);
  out.forEach((p,i)=>{fit(p,ref[i]);assert.equal(p.addedRow,ref[i].row);assert.equal(p.k,i+1);});
  assert.equal(JSON.stringify(d),original);
});
test('cumulative order is an explicit permutation of input row identities',()=>{
  const d=rows('pair');d[0].label=d[1].label='Duplicate';
  assert.deepEqual(P.cumulative(d,[2,1]).map(r=>r.addedRow),[2,1]);
  for(const order of [[1,1],[1],[1,3],[1,NaN]]) assert.throws(()=>P.cumulative(d,order),/order.*row/i);
  assert.match(P.cumulativeHTML(d,[2,1]),/Added input row/);
});
