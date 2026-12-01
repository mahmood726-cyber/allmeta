const {test}=require('node:test'),assert=require('node:assert/strict');
const {oracle,compare,text}=require('./parity-b2-helper.cjs'),P=require('../parity-b2.js');
test('F169 vi input matches R and names refused zero/negative values; tolerance 1e-6',()=>{
  for(const id of ['variance','variance-missing']) {
    const c=oracle[id];compare(P.analyze(text(c,true),{input:'vi'}).fit,c.expected);
  }
  for(const [id,value] of [['variance-zero',0],['variance-negative',-.1]]) {
    assert.ok(oracle[id].error);
    assert.throws(()=>P.analyze(`.1,.04,A\n.2,${value},B`,{input:'vi'}),new RegExp(`Row 2.*${value}`));
  }
  const out=P.analyze('.1,.04,"<img onerror=alert(1)>, X"\n.2,.09,B',{input:'vi'});
  assert.equal(out.rows[0].label,'<img onerror=alert(1)>, X');
  assert.throws(()=>P.analyze('.1,whoops,A',{input:'vi'}),/Row 1.*whoops/);
});
