const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('R comparison scope is stated without claiming DOM or archive validation',()=>{
 const html=page().html;
 assert.doesNotMatch(html,/recomputes every displayed quantity/);
 assert.match(html,/stored numerical results/);
 assert.match(html,/only Held/);
 assert.match(html,/does not test displayed text, refusals or the pooled model/);
});
