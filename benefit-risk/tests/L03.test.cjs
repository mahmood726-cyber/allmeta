const test=require('node:test');
const assert=require('node:assert/strict');
const {parse}=require('../input.js');
const {buildScript}=require('../r-verify.js');
const BR=require('../../shared/benefit-risk-v1.js');
test('paired explicit endpoints reach engine and R; absent endpoints are independently derived',()=>{
 const p=parse('x,X,benefit,1,0,10','A,x,2\nB,x,8');
 assert.deepEqual(p.issues,[]); assert.equal(p.criteria[0].best,10);
 const input={criteria:p.criteria,treatments:p.treatments,iterations:10,seed:1};
 const result=BR.analyze(input); assert.equal(result.deterministic[0].value,0.8);
 const r=buildScript({input,result}); assert.match(r,/crit_best <- c\(10\)/);
 assert.match(r,/is.finite\(crit_worst\[j\]\)/);
 assert.match(parse('x,X,benefit,1,0,','A,x,2\nB,x,8').issues.join(';'),/Criteria line 1/);
});
