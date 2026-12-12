const {test}=require('node:test'),assert=require('node:assert/strict');
require('../../shared/ma-core.js');const T=require('../../shared/transportability-v1.js');
test('missing modifier diagnostic identifies the refused study and field',()=>{
 const studies=[1,2,3,4,5,6,7,8].map(x=>({label:'trial-'+x,x,est:x/10,se:.2}));studies[1].x=NaN;
 const r=T.transport({studies,target:4});assert.equal(r.ok,false);
 assert.match(r.error,/study 2: x/);assert.match(r.error,/no rows were dropped/);
});
