const {test}=require('node:test');const assert=require('node:assert/strict');const format=require('../src/ui/outputFormat');
test('zero summaries are present; nonfinite or missing summaries are absent',()=>{
 for(const v of [0,-1,1])assert.equal(format.hasSummaryValue(v),true);
 for(const v of [null,undefined,NaN,Infinity])assert.equal(format.hasSummaryValue(v),false);
});
test('EVPI decision uses the calculator currentDecision field',()=>{
 assert.equal(format.evpiDecision({currentDecision:'adopt'}),'Intervention');assert.equal(format.evpiDecision({currentDecision:'reject'}),'Comparator');
});
