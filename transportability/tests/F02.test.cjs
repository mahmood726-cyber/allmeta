const {test}=require('node:test'), assert=require('node:assert/strict');
require('../../shared/ma-core.js');
const T=require('../../shared/transportability-v1.js');
const clean=()=>[1,2,3,4].map(x=>({label:'trial-'+x,est:x/10,se:.2,x}));
test('F02 refuses coercion and names the refused study and field',()=>{
  for (const field of ['est','se','x']) for (const value of [null,'0.2',NaN,Infinity]) {
    const studies=clean(); studies[1][field]=value;
    const r=T.transport({studies,target:2});
    assert.equal(r.ok,false,field+' '+value);
    assert.match(r.error,/study 2/); assert.ok(r.error.includes(field));
  }
});
test('F02 refuses whole input instead of dropping invalid rows',()=>{
  const studies=clean(); studies[1].se=0;
  assert.equal(T.transport({studies,target:2}).ok,false);
  for(const target of [null,'2',false,NaN,Infinity]) assert.equal(T.transport({studies:clean(),target}).ok,false);
  for(const studies of [{},[...clean(),null],new Array(4)]) assert.equal(T.transport({studies,target:2}).ok,false);
});
