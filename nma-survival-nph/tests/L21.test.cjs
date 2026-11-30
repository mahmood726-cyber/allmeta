const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('revision guard rejects asynchronous output after an edit or refit',()=>{
 const P=require('../page-local.js');assert.equal(typeof P.createRevision,'function');
 const r=P.createRevision(), token=r.current();assert.ok(r.isCurrent(token));
 r.invalidate();assert.equal(r.isCurrent(token),false);assert.ok(r.isCurrent(r.current()));
 const js=fs.readFileSync('nma-survival-nph/r-verify.js','utf8');
 assert.match(js,/addEventListener\("input", invalidate\)/);
 assert.match(js,/addEventListener\("change", invalidate\)/);
 assert.match(js,/addEventListener\("click", invalidate\)/);
 assert.match(js,/if \(!revision.isCurrent\(token\)\) return;/);
});
