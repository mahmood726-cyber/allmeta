const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('duplicate arms identify both input rows before contrasts are built',()=>{
 const a=[row('trial','A'),row('trial','B'),row('trial','A')];
 assert.throws(()=>S.fit(a),/row 3.*duplicate.*row 1.*trial.*A.*1/);
 assert.doesNotThrow(()=>S.fit([row('trial','A'),row('trial','B'),row('trial','A','2'),row('trial','B','2')]));
});
