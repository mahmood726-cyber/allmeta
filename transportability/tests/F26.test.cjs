const {test}=require('node:test'),assert=require('node:assert/strict');
globalThis.AlmMaCore=require('../../shared/ma-core.js');
globalThis.AlmMultiplicativeNMA=require('../../shared/multiplicative-nma.js');
const T=require('../../shared/transported-nma-v1.js');
const rows=()=>[0,1,2].map(i=>({study:i,trtA:'A',trtB:'B',yi:1+i/2,sei:1}));
const studies=()=>[0,1,2].map(x=>({cov:{x}}));
test('F26 refuses nonnumeric targets, unmapped contrasts and invalid rows',()=>{
 for(const x of [null,'1',NaN,Infinity]) assert.equal(T.weights(studies(),{x}).ok,false);
 for(const study of [undefined,-1,3,'1']) { const r=rows();r[1].study=study;assert.equal(T.run({studies:studies(),target:{x:1},rows:r,treatments:['A','B']}).ok,false); }
 for(const change of [{sei:0},{yi:null},{trtA:'unknown'}]) {const r=rows();Object.assign(r[1],change);assert.equal(T.fit(r,['A','B'],null,{}).ok,false);}
 for(const weights of [[1,0,1],[1,NaN,1]]) assert.equal(T.fit(rows(),['A','B'],weights,{}).ok,false);
});
test('F26 sparse inputs are refused without throwing or default weights',()=>{
 assert.equal(T.weights(new Array(3),{x:1}).ok,false);
 assert.equal(T.fit(new Array(3),['A','B'],null,{}).ok,false);
 assert.equal(T.fit(rows(),['A','B'],new Array(3),{}).ok,false);
});
