const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('invalid probability targets refuse analysis; blanks are optional and zero-width mass is zero',()=>{
 const h=load();
 for(const [id,value] of [['f-threshold','x'],['f-threshold','1junk'],['f-rope','-1'],['f-rope','Infinity']]) {
  h.el('f-threshold').value='0'; h.el('f-rope').value='.1'; h.el(id).value=value; h.api.render(); assert.equal(h.c.__almRCheckInputs(),null);
 }
 h.el('f-threshold').value=''; h.el('f-rope').value='0'; h.api.render();
 assert.equal(h.c.__almRCheckInputs().page.pLess,null); assert.equal(h.c.__almRCheckInputs().page.pInside,0);
 h.rcheck(); assert.match(h.c.__almBayesMARScript(),/rope >= 0/);
});
