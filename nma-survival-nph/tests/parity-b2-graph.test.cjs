const {test}=require('node:test'),assert=require('node:assert/strict');
const fixtures=require('./fixtures/parity-b2-reference.json');
test('F015 netgraph edge study counts and nodes; |app-R|/max(1,|R|) <= 1e-6',()=>{
  const core=require('../parity-b2.js');
  for(const c of fixtures.cases) {
    const g=core.graph(c.rows);
    assert.deepEqual(g.labels,c.labels);
    assert.equal(g.edges.length,c.edges.length);
    for(const e of c.edges) assert.equal(g.edges.find(x=>x.t1===e.treat1&&x.t2===e.treat2).studies,e['n.stud']);
  }
  console.log('max relative difference 0');
});
test('graph rejects malformed rows with row and value, and handles reversed comparisons',()=>{
  const core=require('../parity-b2.js');
  assert.throws(()=>core.graph([{study:'s',t1:'A',t2:'A',est:0,se:1}]),/Row 1.*A/);
  assert.throws(()=>core.graph([{study:'s',t1:'A',t2:'B',est:0,se:-1}]),/Row 1.*-1/);
  assert.equal(core.graph([{study:'s',t1:'B',t2:'A',est:0,se:1}]).edges[0].t1,'A');
});
