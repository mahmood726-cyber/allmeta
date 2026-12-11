const {test}=require('node:test'),assert=require('node:assert/strict');
const page=require('./page-harness.cjs');
for (const row of ['bad,1,0,4','bad,1,-1,4','bad,1,2','bad,1,2,3,4']) {
  test('F01 refuses malformed row: '+row,()=>{
    const {sb,els}=page();
    els['btn-example'].handlers.click();
    assert.ok(sb.__lastTransport.ok);
    const data='A,1,1,1\n'+row+'\nC,3,1,3\nD,4,1,4';
    assert.deepEqual(Array.from(sb.__almTransport.parse(data).bad),[2]);
    els['f-data'].value=data;
    assert.equal(sb.__almTransport.run(),null);
    assert.equal(els.result.innerHTML,'<p class="badge flag">Invalid row on line 2 (use exactly label, effect, SE, modifier; numbers must be finite and SE positive).</p>');
    assert.equal(els.plot.innerHTML,'');
    assert.equal(sb.__lastTransportInput,null);
  });
}
test('F01 reports every invalid physical line while allowing comments and blank lines',()=>{
  const {sb}=page();
  const rows=sb.__almTransport.parse('# comment\n\nA,1,1,1\nbad,1,0,4\nbad,1,2\nbad,1,2,3,4\nbad,NaN,1,2\nbad,1,Infinity,2\nC,3,1,3\nD,4,1,4');
  assert.deepEqual(Array.from(rows.bad),[4,5,6,7,8]);
  assert.equal(rows.length,3);
});
