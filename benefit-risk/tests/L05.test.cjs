const test=require('node:test');
const assert=require('node:assert/strict');
const {parse}=require('../input.js');
test('malformed rows are refused with line and treatment, never silently lost',()=>{
 for (const row of ['Lost,x,nope','Lost,x,2junk','Lost,x,','Lost,x,2,-1','Lost,x,2,nope','Lost,x','Lost,x,2,1,extra']) {
  const p=parse('x,Outcome,benefit,1','A,x,0\nB,x,1\n'+row);
  assert.match(p.issues.join(';'),/Performance line 3.*Lost/);
 }
 for (const row of ['x,X,other,1','x,X,benefit,bad','x,X,benefit,1junk','x,X','x,X,benefit,1,extra'])
  assert.match(parse(row,'A,x,0\nB,x,1').issues.join(';'),/Criteria line 1/);
});
test('zero, scientific notation, reserved names and duplicate diagnostics remain supported',()=>{
 const p=parse('constructor,X,benefit,1','__proto__,constructor,0,0\nB,constructor,1e-3');
 assert.deepEqual(p.issues,[]); assert.equal(p.treatments[0].perf.constructor.mean,0);
 assert.match(parse('x,X,benefit,1','A,x,0\nA,x,1').issues.join(';'),/duplicate/);
});
