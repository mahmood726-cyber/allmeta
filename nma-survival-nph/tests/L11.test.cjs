const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('pooled heading names the reference and available IV estimand',()=>{
 const P=fs.existsSync('nma-survival-nph/page-local.js')?require('../page-local.js'):{};
 assert.equal(typeof P.pooledHeading,'function');
 assert.match(P.pooledHeading('A'),/vs A/);assert.match(P.pooledHeading('A'),/available/);
 assert.doesNotMatch(P.pooledHeading('A'),/time-averaged/);
 assert.match(fs.readFileSync('nma-survival-nph/index.html','utf8'),/AlmNphPage.pooledHeading\(res.globalRef\)/);
});
