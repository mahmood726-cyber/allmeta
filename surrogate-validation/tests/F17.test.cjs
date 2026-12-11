const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js'); const {rverify,example,read}=require('./helpers.cjs');
test('F17: R serialization distinguishes nonfinite failure from legitimate null',()=>{
 const pairs=example(), r=S.analyze({pairs});
 for(const value of [NaN,Infinity,-Infinity,'12']) {
  assert.throws(()=>rverify({...r,Q:value},pairs).buildScript(),/finite numeric/);
  assert.throws(()=>rverify({...r,loo:[{r2:value}]},pairs).buildScript(),/finite numeric/);
 }
 assert.match(rverify({...r,ste:null},pairs).buildScript(),/ste = NA/);
});
