const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('results and warnings have live regions and a keyboard scroll target',()=>{
 const html=fs.readFileSync('nma-survival-nph/index.html','utf8');
 assert.match(html,/<div id="out"[^>]*tabindex="0"[^>]*aria-live="polite"/);
 assert.match(html,/id="note"[^>]*role="status"/);
 assert.match(html,/#out\s*\{[^}]*overflow-x:\s*auto/);
 assert.match(html,/<th scope=\\"col\\">Treatment/);
});
