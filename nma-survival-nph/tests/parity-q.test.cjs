const {test}=require('node:test'), assert=require('node:assert/strict');
const fixtures=require('./fixtures/parity-reference.json');
const core=require('../parity-b1.js');
function close(a,b) { if(b===null) return assert.equal(a,null); assert.ok(Math.abs(a-b)<=1e-6*Math.max(Math.abs(b),1e-12),`${a} vs ${b}`); }
test('F002 global common-effect design Q, df and p-values match decomp.design',()=>{
  for(const c of fixtures.cases.filter(c=>c.count===1)) {
    const q=core.designQ(c.rows);
    if(!c.decomp) {assert.equal(q,null);continue;}
    c.decomp.forEach((r,i)=>{close(q.Q[i],r.Q);close(q.df[i],r.df);close(q.pval[i],r.pval);});
  }
});
test('F002 disconnected network refuses statistical decomposition',()=>{
  assert.throws(()=>core.designQ(fixtures.cases.find(c=>c.id==='disconnected').rows),/disconnected|connect/i);
});
