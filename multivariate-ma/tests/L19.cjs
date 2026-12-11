const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L19 assumed mode does not invent a reason for missing correlations',()=>{
 const {w}=page(); const parsed=w.AlmMvPage.parse('a,1,2,3,4\nb,2,2,4,4','rhoW',.5); parsed.outcomes=['A','B'];
 const t=w.AlmMvPlus.texts(parsed,w.AlmMvPlus.compute(parsed),null);
 assert.doesNotMatch(t.methods,/not available/); assert.match(t.methods,/A common within-study correlation/);
});
