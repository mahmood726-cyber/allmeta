const test=require('node:test');
const assert=require('node:assert/strict');
const {weightWarning}=require('../presentation.js');
test('weight clipping and equal-weight fallback are disclosed without changing calculations',()=>{
 assert.match(weightWarning([{weight:0},{weight:-1}]),/equal weights/i);
 assert.match(weightWarning([{weight:1},{weight:-1}]),/negative weights.*zero/i);
 assert.equal(weightWarning([{weight:0.6},{weight:0.4}]),'');
});
