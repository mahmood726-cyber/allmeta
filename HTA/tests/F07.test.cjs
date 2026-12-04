const {test}=require('node:test'); const assert=require('node:assert/strict');
const {ExpressionParser:p}=require('../src/parser/expression');
test('numeric tokens must be complete finite literals',()=>{
 for(const text of ['1.2.3','1e','1e+','1e999']) assert.throws(()=>p.evaluate(text),/numeric literal/);
 // log() is natural and -2^2 is -4, as in R (B7 K2); the old values 2 and 4 pinned the two defects.
 for(const [text,value] of [['1.2e3',1200],['.5',.5],['1.',1],['log(100)',Math.log(100)],['-2^2',-4]]) assert.equal(p.evaluate(text),value);
});
