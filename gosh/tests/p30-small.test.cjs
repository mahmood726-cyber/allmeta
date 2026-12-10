const {test}=require('node:test');
const assert=require('node:assert/strict');
const ref=require('./fixtures/p30-oracle.json');
const load=require('./p30-harness.cjs');
test('gosh subsets<N uses requested draws for k<=15, with R-refitted memberships',()=>{
 const {api,h}=load(); const rows=ref.yi.map((te,i)=>({te,se:Math.sqrt(ref.vi[i])}));
 const result=api.run(rows,'DL',ref.small.res.length,h.window.__almGoshParityFit);
 assert.equal(result.mode,'sampled'); assert.equal(result.results.length,7);
 ref.small.incl.forEach((incl,i)=>{
  const fit=api.fit(rows.filter((_,j)=>incl[j]),'DL',h.window.__almGoshParityFit);
  for(const [a,b] of [['mu','estimate'],['I2','I2']]) assert.ok(Math.abs(fit[a]-ref.small.res[i][b])<=1e-6*Math.max(1e-12,Math.abs(ref.small.res[i][b])));
 });
 assert.equal(api.run(rows,'FE',15,h.window.__almGoshParityFit).mode,'exact');
 assert.equal(api.run(rows,'FE',100,h.window.__almGoshParityFit).results.length,15);
 assert.throws(()=>api.options(4,1),/Draws 1/);
 assert.equal(api.options(4,2.5).count,2); assert.equal(api.options(4,3.5).count,4);
});
