const test=require('node:test');
const assert=require('node:assert/strict');
const {parse}=require('../input.js');
test('refusal ledger names every malformed source row instead of returning a reduced valid matrix',()=>{
 const p=parse('x,Outcome,benefit,1','A,x,0\nB,x,1\nLost,x,missing\nOther,x,2,-1');
 assert.equal(p.issues.length,2);
 assert.match(p.issues[0],/Performance line 3.*Lost,x,missing/);
 assert.match(p.issues[1],/Performance line 4.*Other,x,2,-1/);
});
