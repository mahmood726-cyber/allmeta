const {test}=require('node:test'); const assert=require('node:assert/strict');
const {page}=require('./harness.cjs');
test('L02: every malformed input line stops the entire analysis and names its source line',()=>{
 const {ctx,el}=page(); let calls=0; ctx.AlmFragility.fragility=()=>{calls++; throw Error('must not fit');};
 el('data').value='# header\n8,100,18,100,A\n5,,14,95,B\n5,90,14,95,C\n2.5,10,5,10,D'; ctx.run();
 assert.equal(calls,0); assert.equal(ctx.__almFragilityRState(),null);
 assert.match(el('tbody').innerHTML,/line 3.*line 5/); assert.match(el('tbody').innerHTML,/Not computed/);
 assert.equal(el('mods').innerHTML,'');
});
