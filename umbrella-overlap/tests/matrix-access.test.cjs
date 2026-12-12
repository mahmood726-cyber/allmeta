const {test}=require('node:test'), assert=require('node:assert/strict');
const page=require('./page-harness.cjs');
test('F11: full escaped labels identify both matrix axes and keyboard region',()=>{
 const p=page(), label='A very long review label <safe> & complete';
 p.nodes['f-data'].value=label+': x, y\nSecond: x, z';p.context.__almUmbrellaOverlap.run();
 const h=p.nodes.matrix.innerHTML;
 assert.ok(h.includes('A very long review label &lt;safe&gt; &amp; complete'),'full escaped label missing');
 assert.match(h,/<th scope="col">1\. A very long review label/);assert.match(h,/<th scope="row"/);
 assert.match(p.html,/grid-template-columns:minmax\(300px,27rem\) minmax\(0,1fr\)/);
 assert.match(h,/<caption>/);assert.match(p.html,/<div id="matrix"[^>]*tabindex="0"[^>]*role="region"[^>]*aria-label="[^"]+"/);
 assert.match(p.html,/#matrix\s*\{[^}]*overflow:auto/);
 assert.match(p.html,/<label[^>]*for="f-data"[^>]*id="input-help"/);
 assert.match(p.html,/<textarea[^>]*aria-describedby="input-help"/);
});
