const {test}=require('node:test'); const assert=require('node:assert/strict');
const {page}=require('./harness.cjs');
test('L13: edits clear results and R state without a fit; Compute and example still fit',()=>{
 const {ctx,el}=page(); const real=ctx.AlmFragility.fragility; let calls=0;
 ctx.AlmFragility.fragility=(...a)=>{calls++; return real(...a);};
 for(const [id,event] of [['data','input'],['measure','change']]) {
  el(id).events[event](); assert.equal(calls,0); assert.equal(ctx.__almFragilityRState(),null);
  assert.match(el('tbody').innerHTML,/Compute/); assert.equal(el('mods').innerHTML,'');
 }
 el('btn-run').events.click(); assert.equal(calls,1); assert.ok(ctx.__almFragilityRState());
 el('btn-example').events.click(); assert.equal(calls,2);
});
