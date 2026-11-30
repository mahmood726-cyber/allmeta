const {test}=require('node:test');
const assert=require('node:assert/strict');
const ref=require('./fixtures/p30-oracle.json');
const load=require('./p30-harness.cjs');
test('user seed repeats memberships like gosh seed; different seeds change the stream',()=>{
 const {api,h}=load(); const rows=ref.yi.map((te,i)=>({te,se:Math.sqrt(ref.vi[i])}));
 const run=seed=>api.run(rows,'DL',7,h.window.__almGoshParityFit,seed);
 assert.equal(ref.seedRepeat,true);
 assert.deepEqual(run(9),run(9)); assert.notDeepEqual(run(9).results,run(10).results);
 assert.equal(run(9).seed,9);
 assert.throws(()=>run('bad'),/Seed bad/); assert.throws(()=>run(Infinity),/Seed Infinity/);
 // Same membership sets still carry oracle-checked fits; RNG equality to R is not claimed.
 for(const p of run(9).results) {
  const mask=Array.from({length:4},(_,i)=>p.members.includes(i+1));
  const ix=ref.records.DL.incl.findIndex(a=>JSON.stringify(a)===JSON.stringify(mask));
  assert.ok(ix>=0); assert.ok(Math.abs(p.mu-ref.records.DL.res[ix].estimate)<=1e-6*Math.max(1e-12,Math.abs(p.mu)));
 }
});
