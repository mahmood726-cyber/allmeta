const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('R check describes selected estimates, not rendered HR confidence limits',()=>{
 const js=fs.readFileSync('nma-survival-nph/r-verify.js','utf8');
 assert.doesNotMatch(js,/every (?:number the page displays|displayed value)/);
 assert.match(js,/does not check rendered HR\/CI strings/);
 assert.match(js,/netmeta \(common effect, DerSimonian-Laird\) or metafor::rma.mv \(REML\/ML\)/);
});
test('page summary qualifies the R comparator by estimator',()=>{
 const html=fs.readFileSync('nma-survival-nph/index.html','utf8');
 assert.doesNotMatch(html,/matching netmeta run per time interval|Delegates to the netmeta-verified GLS engine/);
 assert.match(html,/netmeta for common effect\/DL and full-covariance metafor for REML\/ML/);
});
