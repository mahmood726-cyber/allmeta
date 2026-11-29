const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./input-harness.cjs');
const path=require('node:path');
test('L03: cap refusal names limit and clears extras; accepted reruns also clear extras',()=>{
 const h=load(path.join(__dirname,'../index.html')); h.seedExtras();
 h.run(Array.from({length:101},()=>'.1, .2').join('\n'));
 assert.match(h.nodes['input-error'].textContent,/100/);
 assert.equal(h.window.AlmGoshPlus.state,null);
 h.seedExtras(); h.run('.1, .2\n.2, .3\n.3, .4');
 assert.equal(h.window.AlmGoshPlus.state,null);
});
