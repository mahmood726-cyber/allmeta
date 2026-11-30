const {test}=require('node:test'); const assert=require('node:assert/strict');
const {ExpressionParser:p}=require('../src/parser/expression');
test('numeric tokens must be complete finite literals',()=>{
 for(const text of ['1.2.3','1e','1e+','1e999']) assert.throws(()=>p.evaluate(text),/numeric literal/);
 for(const [text,value] of [['1.2e3',1200],['.5',.5],['1.',1],['log(100)',2],['-2^2',4]]) assert.equal(p.evaluate(text),value);
});
