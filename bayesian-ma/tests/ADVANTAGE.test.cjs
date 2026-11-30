const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./worker-harness.cjs');
test('refusal identifies every bad row and label without fitting the valid subset',()=>{
 const h=load();
 const data='Good, 1, .2\nZeroSE, 2, 0\nNegativeSE, 3, -.1';
 const p=h.api.parseStudies(data);
 assert.equal(p.warnings.length,2);
 assert.match(p.warnings[0],/Line 2 \(ZeroSE\): SE must be positive/);
 assert.match(p.warnings[1],/Line 3 \(NegativeSE\): SE must be positive/);
 h.el('f-data').value=data; h.api.render();
 assert.equal(h.c.__almRCheckInputs(),null);
 assert.match(h.el('warn-banner').innerHTML,/ZeroSE/);
 assert.match(h.el('warn-banner').innerHTML,/NegativeSE/);
});
