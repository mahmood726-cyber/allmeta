const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('finite numeric labels including exponent, plus and leading dot sort numerically',()=>{
 const labels=['10','2','1e0','+.5','1e999','text'];
 const r=S.fit(labels.flatMap(iv=>[row('s','A',iv),row('s','B',iv)]));
 assert.deepEqual(r.intervalIds,['+.5','1e0','2','10','1e999','text']);
 const exact=S.fit(['1','1.0'].flatMap(iv=>[row('s','A',iv),row('s','B',iv)]));
 assert.equal(exact.intervalIds.length,2);
});
