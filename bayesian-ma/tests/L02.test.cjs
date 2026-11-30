const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('malformed rows are named and cannot be partially analysed or exported',()=>{
 const h=load();
 for(const data of ['Bad row, garbage, 0.2\nGood, 1, 0.2','Bad row, 1junk, 0.2\nGood, 1, 0.2','Bad row, 1, 0\nGood, 1, 0.2']) {
  const p=h.api.parseStudies(data); assert.match(p.warnings.join(' '), /Line 1.*Bad row/);
  h.el('f-data').value=data; h.api.render(); assert.equal(h.c.__almRCheckInputs(),null); assert.equal(h.api.currentSvg(),null);
  assert.equal(h.c.__almReceiptStudies().length,0);
 }
 const p=h.api.parseStudies('label, estimate, SE\nGood, -1e-2, .2'); assert.equal(p.warnings.length,0); assert.equal(p.studies[0].est,-.01);
});