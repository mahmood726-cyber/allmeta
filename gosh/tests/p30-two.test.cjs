const {test}=require('node:test');
const assert=require('node:assert/strict');
const ref=require('./fixtures/p30-oracle.json');
const load=require('./p30-harness.cjs');
test('two-study optional analysis returns all three fits matching gosh',()=>{
 const {api,h}=load(); const rows=ref.yi.slice(0,2).map((te,i)=>({te,se:Math.sqrt(ref.vi[i])}));
 const out=api.run(rows,'DL',3,h.window.__almGoshParityFit);
 assert.equal(out.mode,'exact');assert.equal(out.results.length,3);
 for(const p of out.results) {
  const mask=Array.from({length:2},(_,i)=>p.members.includes(i+1));
  const ix=ref.two.incl.findIndex(a=>JSON.stringify(a)===JSON.stringify(mask));
  assert.ok(ix>=0);
  for(const [a,b] of [['mu','estimate'],['I2','I2'],['Q','QE']]) assert.ok(Math.abs(p[a]-ref.two.res[ix][b])<=1e-6*Math.max(1e-12,Math.abs(ref.two.res[ix][b])));
 }
 assert.equal(api.run(rows,'FE',2,h.window.__almGoshParityFit).mode,'sampled');
 assert.throws(()=>api.run(rows.slice(0,1),'FE',3,h.window.__almGoshParityFit),/Study count 1/);
 // Existing primary Run contract remains unchanged.
 assert.equal(h.run('-0.7,0.2,A\n0.1,0.3,B'),null);
});
