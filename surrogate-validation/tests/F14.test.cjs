const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js'); const {read,example}=require('./helpers.cjs');
test('F14: format instructions are associated and grid children can shrink',()=>{
 const h=read('surrogate-validation/index.html');assert.match(h,/<label[^>]*for="f-data"[^>]*id="input-format"/);assert.match(h,/<textarea[^>]*aria-describedby="input-format"/);
 assert.match(h,/minmax\(0,1fr\)/);assert.match(h,/\.layout>\*\{min-width:0\}/);
});
