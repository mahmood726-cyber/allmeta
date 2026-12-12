const {test}=require('node:test'), assert=require('node:assert/strict');
const fixtures=require('./fixtures/parity-reference.json'), core=require('../parity-b1.js');
test('F012 component count and membership match netconnection including disconnected and multiarm graphs',()=>{
  for(const c of fixtures.cases) {
    const result=core.components(c.rows);
    assert.equal(result.length,c.count,c.id);
    for(let i=0;i<c.labels.length;i++)for(let j=0;j<c.labels.length;j++) {
      const same=result.some(g=>g.includes(c.labels[i])&&g.includes(c.labels[j]));
      assert.equal(same,c.distance[i][j]!==null,`${c.id}: ${i}/${j}`);
    }
  }
});
test('component API names malformed row and value',()=>{
  assert.throws(()=>core.components([{study:'s',t1:'A',t2:'A'}]),/Row 1.*A/);
});
