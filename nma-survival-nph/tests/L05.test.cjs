const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('single arms are named, empty intervals retained, reference comes from comparisons',()=>{
 const r=S.fit([row('lonely','A','2'),row('trial','B'),row('trial','C')]);
 assert.deepEqual(r.intervalIds,['1','2']);
 assert.match(r.warnings.join(' '),/lonely.*2.*single arm/);
 assert.match(r.warnings.join(' '),/interval 2: no contrasts/);
 assert.equal(r.globalRef,'B');assert.ok(r.pooled.C);assert.equal(r.intervals['2'],undefined);
});
