const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('numeric prior controls slider/readout; generic restore excludes the derived range',()=>{
 const h=load(); h.el('f-tau0').value='100'; h.api.render();
 assert.equal(Number(h.el('f-slider').value),2); assert.equal(h.el('slider-val').textContent,'100.00');
 assert.match(h.html,/selectors:.*input\[type=number\]/); assert.doesNotMatch(h.html,/selectors:.*input\[type=range\]/);
 h.el('f-tau0').value='10000'; h.api.render(); assert.equal(h.el('f-tau0').value,'10000'); assert.equal(h.el('slider-val').textContent,'10000.00 (outside slider range)');
});
