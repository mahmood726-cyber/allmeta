const {test}=require('node:test');
const assert=require('node:assert/strict');
const oracle=require('./fixtures/p30-inputs.json');
const load=require('./p30-harness.cjs');
test('draw-count acceptance, ties-to-even and exact fallback match R executions',()=>{
 const {api}=load();
 for(const [value,expected] of Object.entries(oracle)) {
  if(typeof expected==='number') assert.equal(api.options(4,+value).count,expected);
  else assert.throws(()=>api.options(4,+value),new RegExp('Draws '+value));
 }
});
