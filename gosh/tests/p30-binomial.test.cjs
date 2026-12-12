const {test}=require('node:test');
const assert=require('node:assert/strict');
const ref=require('./fixtures/p30-oracle.json');
const load=require('./p30-harness.cjs');
test('conditional binomial size probabilities match R dbinom, including singletons',()=>{
 const {api}=load();
 for(const [k,expected] of Object.entries(ref.prob)) api.probabilities(+k).forEach((p,i)=>assert.ok(Math.abs(p-expected[i])<=1e-6*Math.abs(expected[i])));
});
test('sampled memberships from gosh are refitted with the page engine against R',()=>{
 const {api,h}=load(); const rows=Array.from({length:16},(_,i)=>({te:ref.yi[i%4],se:Math.sqrt(ref.vi[i%4])}));
 ref.large.incl.forEach((incl,i)=>{
  const p=api.fit(rows.filter((_,j)=>incl[j]),'DL',h.window.__almGoshParityFit);
  for(const [js,r] of [['mu','estimate'],['I2','I2'],['Q','QE'],['tau2','tau2']]) assert.ok(Math.abs((p[js]||0)-ref.large.res[i][r])<=1e-6*Math.max(1e-12,Math.abs(ref.large.res[i][r])),js);
 });
});
test('sampler admits singleton and full sets; new mode does not alter main output',()=>{
 const {api,h}=load(), before=JSON.stringify(h.window._almLastGosh());
 const counts=Array(17).fill(0); const random=api.random(42);
 for(let i=0;i<1000000;i++) counts[api.members(16,random).length]++;
 assert.ok(counts[1]>0 && counts[16]>0);
 api.probabilities(16).forEach((p,i)=>assert.ok(Math.abs(counts[i+1]/1000000-p)<=6*Math.sqrt(p*(1-p)/1000000)+1/1000000, 'size '+(i+1)+' frequency'));
 assert.equal(JSON.stringify(h.window._almLastGosh()),before);
});
