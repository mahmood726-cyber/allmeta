const {test}=require('node:test'),assert=require('node:assert/strict');
globalThis.AlmMaCore=require('../../shared/ma-core.js');
globalThis.AlmMultiplicativeNMA=require('../../shared/multiplicative-nma.js');
const T=require('../../shared/transported-nma-v1.js');
const rows=()=>[0,1,2].map(i=>({study:i,trtA:'A',trtB:'B',yi:1+i/2,sei:1}));
const studies=()=>[0,1,2].map(x=>({cov:{x}}));
test('F27 refuses a saturated network rather than inventing residual df',()=>{
 const r=T.fit([{study:0,trtA:'A',trtB:'B',yi:1,sei:.1}],['A','B'],null,{});
 assert.equal(r.ok,false);assert.match(r.error,/degrees of freedom/);
});
