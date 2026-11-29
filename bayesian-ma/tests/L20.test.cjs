const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('results announce updates and pure SVG exposes a description',()=>{
 const h=load(); assert.match(h.html,/<div id="stats-wrap"[^>]*aria-live="polite"/);
 assert.match(h.html,/aria-label="Studies: label, estimate, SE"/);
 const s=h.el('svg-host').innerHTML; assert.match(s,/<svg[^>]*role="img"/); assert.match(s,/<title/); assert.match(s,/<desc/);
});
