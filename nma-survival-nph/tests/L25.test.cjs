const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('file URLs disable WebR with a reason while local core and R download remain available',()=>{
 const P=require('../page-local.js');assert.equal(typeof P.webRUnavailable,'function');
 assert.match(P.webRUnavailable('file:'),/HTTP.*Download R script/);
 assert.equal(P.webRUnavailable('https:'),'');
 const js=fs.readFileSync('nma-survival-nph/r-verify.js','utf8');assert.match(js,/fileReason.*webRUnavailable/);assert.match(js,/disabled = true/);
 assert.doesNotMatch(fs.readFileSync('nma-survival-nph/index.html','utf8'),/ Offline\./);
});
