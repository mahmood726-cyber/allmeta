const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const S=require('../../shared/nma-survival-nph.js');
const row=(study,treatment,interval='1')=>({study,treatment,interval,events:20,ptime:100});
test('analysis snapshot preserves raw input, options, warnings and full precision; refuses missing/nonfinite results',()=>{
 const P=require('../page-local.js');assert.equal(typeof P.snapshot,'function');
 const rows=[row('s','A'),row('s','B')], opts={model:'fe'}, res=S.fit(rows,opts);
 const st={rows,opts,res};const out=JSON.parse(P.snapshot('# original\n',st));
 assert.equal(out.rawInput,'# original\n');assert.deepEqual(out.analysis,st);
 assert.throws(()=>P.snapshot('',null),/current/);
 assert.throws(()=>P.snapshot('',{...st,res:{value:Infinity}}),/non-finite/);
 assert.match(fs.readFileSync('nma-survival-nph/index.html','utf8'),/id="export-json"/);
});
