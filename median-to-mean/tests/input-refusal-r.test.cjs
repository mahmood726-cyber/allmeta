const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const run=require('./r-run.cjs');
for(const scenario of ['C1','C2','C3']) for(const [id,values] of Object.entries({
  L01:{m:''},L02:{a:9,q1:7,m:5,q3:3,b:1},
  L04:{a:-1e308,q1:-1e308,m:0,q3:1e308,b:1e308}
})) test(`${id} ${scenario}: R agrees with refusal without claiming numerical agreement`,()=>{
  const p=page();p.set({scenario,...values});
  assert.equal(p.ctx.__almLastM2M().refused,true);
  const out=run(p.ctx.__almM2MRScript(),`${id}-${scenario}-refusal`);
  assert.match(out,/refuses the input .*\sok/m);
  assert.match(out,/^NOT CHECKED/m);
  assert.doesNotMatch(out,/^(?:MISMATCH|MATCH|PARTIAL MATCH)/m);
});
