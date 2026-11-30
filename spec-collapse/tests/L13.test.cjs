const {test}=require('node:test'), assert=require('node:assert/strict');
const {page}=require('./harness.cjs');
test('L13: refuse underflow/overflow SE and clear results on numerical failure',()=>{
 const {ctx,elements}=page();
 for(const se of ['1e-200','1e200']) assert.equal(ctx.parse('.1,.2\n.2,.3\n.3,'+se).studies.length,0);
 for(const fail of [()=>{throw Error('forced numerical failure');},()=>({specs:[],concordance:{pctSig:NaN},naive:{theta:Infinity},weighted:{theta:NaN}})]) {
  ctx.AlmSpecCollapse.analyze=fail;
  assert.doesNotThrow(()=>ctx.run());
  assert.equal(ctx.__lastSpec,null); assert.equal(elements.cards.innerHTML,''); assert.equal(elements.specs.innerHTML,'');
  assert.match(elements.banner.textContent,/numerical|finite/i);
 }
});
