const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('HR range warning covers overflow, underflow and rounding without changing values',()=>{
 const P=require('../page-local.js');assert.equal(typeof P.hrWarning,'function');
 assert.match(P.hrWarning({logHR:710,se:1}),/range/);
 assert.match(P.hrWarning({logHR:-750,se:1}),/range/);
 assert.match(P.hrWarning({logHR:-10,se:.1}),/round/);
 assert.equal(P.hrWarning({logHR:0,se:.1}),'');
 assert.match(fs.readFileSync('nma-survival-nph/index.html','utf8'),/AlmNphPage.hrWarning\(e\)/);
});
