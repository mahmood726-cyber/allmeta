const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('conditional scope includes zero heterogeneity and the single-study convention',()=>{
 const h=load(); h.el('f-data').value='A, 1, .2'; h.api.render();
 assert.match(h.el('stats-wrap').innerHTML,/one study/i);
 assert.match(h.el('stats-wrap').innerHTML,/treated as known/);
 assert.doesNotMatch(h.html,/5-30%/);
});
