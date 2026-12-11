const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('non-significant confidence level is not rounded to 100%',()=>{
 const {context,nodes}=page();
 nodes.alpha.value='0.005'; nodes.run.click();
 assert.match(nodes.statement.textContent,/99\.5% level/);
 assert.doesNotMatch(nodes.statement.textContent,/100% level/);
 assert.match(page().html,/normal prior family/);
 assert.match(page().html,/SD and narrative widths are on the analysis scale \(log scale for ratios\)/);
});
test('tiny narrative percentages do not print zero',()=>{
 const {context}=page();
 const r=context.AlmReverseBayes.analyze(100,1);
 assert.doesNotMatch(context.RevBayesPresentation.statement(r),/SD ≈ 0%/);
});

test('exported statement equals the displayed corrected statement',async()=>{
 const {context,nodes}=page();nodes.alpha.value='0.005';nodes.run.click();
 const receipt=await context.RevBayesIO.receipt(context._almLastRevBayes);
 assert.equal(receipt.payload.analysis.r.statement,nodes.statement.textContent);
 assert.equal(receipt.payload.displayed.statement,nodes.statement.textContent);
});
