const {test}=require('node:test'), assert=require('node:assert/strict');
const fixtures=require('./fixtures/parity-reference.json'), core=require('../parity-b1.js');
test('F014 every shortest-path cell matches netdistance including unreachable pairs',()=>{
  for(const c of fixtures.cases) {
    const d=core.distances(c.rows);
    c.labels.forEach((a,i)=>c.labels.forEach((b,j)=>{
      assert.equal(d.matrix[d.labels.indexOf(a)][d.labels.indexOf(b)],c.distance[i][j],`${c.id}: ${a}/${b}`);
    }));
  }
});
