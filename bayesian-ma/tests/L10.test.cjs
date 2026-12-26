const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('numerical range errors and PM throws clear cards and reusable results',()=>{
 const h=load();
 for(const data of ['Huge, 1, 1e200','Tiny, 1, 1e-200','Overflow, 1e308, .1']) {
  h.el('f-data').value=data; h.api.render(); assert.equal(h.c.__almRCheckInputs(),null); assert.doesNotMatch(h.el('stats-wrap').innerHTML,/Posterior mean/); assert.equal(h.api.currentSvg(),null);
 }
 h.el('f-data').value='A, 1, .2\nB, 2, .3'; h.c.AlmMaCore.tau2PM=()=>{throw Error('injected PM failure');};
 assert.doesNotThrow(()=>h.api.render()); assert.equal(h.c.__almRCheckInputs(),null); assert.match(h.el('warn-banner').innerHTML,/injected PM failure/);
});