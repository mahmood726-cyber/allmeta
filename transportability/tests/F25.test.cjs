const {test}=require('node:test'),assert=require('node:assert/strict');
globalThis.AlmMaCore=require('../../shared/ma-core.js');
globalThis.AlmMultiplicativeNMA=require('../../shared/multiplicative-nma.js');
const T=require('../../shared/transported-nma-v1.js');
const rows=()=>[0,1,2].map(i=>({study:i,trtA:'A',trtB:'B',yi:1+i/2,sei:1}));
const studies=()=>[0,1,2].map(x=>({cov:{x}}));
test('F25 refuses failed balancing and outside-range targets in tiny units',()=>{
 const a=T.run({studies:[0,1,2].map(x=>({cov:{x,z:2*x}})),target:{x:.5,z:1},rows:rows(),treatments:['A','B']});
 assert.equal(a.ok,false);assert.match(a.error,/converge/);
 const b=T.run({studies:[0,1,2].map(x=>({cov:{x:x*1e-12}})),target:{x:3e-12},rows:rows(),treatments:['A','B']});
 assert.equal(b.ok,false);
 const c=T.run({studies:studies(),target:{x:1},rows:rows(),treatments:['A','B']});
 assert.equal(c.ok,true);assert.doesNotMatch(c.verdict,/population-relevant ranking/);
});
