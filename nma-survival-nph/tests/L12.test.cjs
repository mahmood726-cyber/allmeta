const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('chosen participating reference reverses two-arm effects and rejects an absent reference',()=>{
 const rows=[row('trial','A'),{...row('trial','B'),events:10}];
 const a=S.fit(rows), b=S.fit(rows,{ref:'B'});
 assert.equal(b.globalRef,'B');assert.equal(b.intervals['1'].refTreat,'B');
 assert.equal(b.pooled.A.logHR,-a.pooled.B.logHR);
 assert.throws(()=>S.fit(rows,{ref:'C'}),/reference.*comparison/);
 const html=fs.readFileSync('nma-survival-nph/index.html','utf8');
 assert.match(html,/id="reference"/);assert.match(html,/fitOpts.ref/);
});
