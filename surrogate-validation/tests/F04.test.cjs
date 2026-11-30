const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js');
const {example}=require('./helpers.cjs');
test('F04: API refuses invalid numeric types atomically and identifies row and field',()=>{
 const pairs=example();
 for(const value of [null, '1', undefined, NaN, Infinity]) for(const key of ['s','f','seF']) {
  const bad={label:'bad trial',s:1,f:2,seF:0.1}; bad[key]=value;
  const r=S.analyze({pairs:[...pairs,bad]});
  assert.equal(r.ok,false); assert.match(r.error,/row 7/); assert.ok(r.error.includes(key));
 }
 assert.equal(S.analyze({pairs}).k,6);
});
