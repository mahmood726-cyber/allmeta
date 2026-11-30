const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('downloaded check discloses unpinned versions and separate archive tolerance',()=>{
 const js=fs.readFileSync('nma-survival-nph/r-verify.js','utf8');
 assert.match(js,/not a replay of the version-pinned paper archive/);
 assert.match(js,/installed package versions are not pinned/);
 assert.match(js,/build label is not verified source provenance/);
});
