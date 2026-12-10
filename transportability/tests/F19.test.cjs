const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('F19 identifies mean CI and absence of new-study PI',()=>{
 const h=fs.readFileSync('transportability/index.html','utf8');
 assert.match(h,/provides a mean-effect confidence interval, not a new-study prediction interval/);
 assert.doesNotMatch(h,/prediction-interval variant/);
});
