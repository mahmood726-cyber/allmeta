const {test}=require('node:test'), assert=require('node:assert/strict');
const page=require('./page-harness.cjs');
test('B9 pooling panel: example loads, shows naive vs adjusted with width ratio < 1',()=>{
 const p=page(); p.nodes['btn-example'].handlers.click();
 const a=p.context.__lastPooling; assert.equal(a.ok,true);
 assert.ok(a.fpf.unique<1&&a.fpf.glsExact<1&&a.fpf.glsApprox<1);
 const h=p.nodes['pool-out'].innerHTML;
 assert.match(h,/<caption>/);assert.match(h,/Naive \(reviews as independent\)/);assert.match(h,/false precision/);
 assert.match(h,/<div class="scroll" tabindex="0" role="region" aria-label=/);
});
test('B9 pooling panel: review-level path, errors, escaping, empty state',()=>{
 const p=page(),d=p.nodes['f-data'];
 d.value='A <b>: x, y\nB: x, y';p.context.__almUmbrellaOverlap.run();
 assert.match(p.nodes['pool-out'].innerHTML,/Give one pooled estimate/);
 p.nodes['f-est'].value='A: 0.5, 0.1\nB: 0.5, 0.1';p.nodes['f-est'].handlers.input();
 assert.ok(Math.abs(p.context.__lastPooling.fpf.glsApprox-Math.SQRT1_2)<1e-5);
 p.nodes['f-est'].value='A: 0.5, 0.1';p.nodes['f-est'].handlers.input();
 assert.match(p.nodes['pool-out'].innerHTML,/one estimate per review/);
 p.nodes['f-effects'].value='x, 0.1, 0.2\n<i>bad';p.nodes['f-effects'].handlers.input();
 const h=p.nodes['pool-out'].innerHTML;assert.ok(!h.includes('<i>bad'));assert.match(h,/missing or invalid for: y/);
 d.value='A: x';p.context.__almUmbrellaOverlap.run();assert.match(p.nodes['pool-out'].innerHTML,/Give one pooled/);
});
test('B9 pooling panel: accessible labels and 390px-safe layout',()=>{
 const p=page();
 assert.match(p.html,/<label[^>]*for="f-effects"[^>]*id="effects-help"/);assert.match(p.html,/<textarea id="f-effects" aria-describedby="effects-help"/);
 assert.match(p.html,/<label[^>]*for="f-est"[^>]*id="est-help"/);assert.match(p.html,/<textarea id="f-est" aria-describedby="est-help"/);
 assert.match(p.html,/\.layout>\*\{min-width:0\}/);assert.match(p.html,/\.scroll\{overflow:auto;max-width:100%\}/);assert.match(p.html,/id="pool-out" role="status" aria-live="polite"/);
});
