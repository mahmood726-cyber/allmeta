const {test}=require('node:test');const assert=require('node:assert/strict');const S=require('../../shared/surrogate-v1.js');const {example}=require('./helpers.cjs');
test('row diagnostic identifies trial, position and field without silently fitting a subset',()=>{
 const r=S.analyze({pairs:[...example(),{label:'Missing final effect',s:4,f:null,seF:.1}]});
 assert.equal(r.ok,false);assert.match(r.error,/row 7/);assert.match(r.error,/Missing final effect/);assert.match(r.error,/f must be finite/);assert.match(r.error,/No rows analysed/);
});
